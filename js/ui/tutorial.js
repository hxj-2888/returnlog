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

  /* ---------------- 4 页图文指南弹窗 ---------------- */
  var guidePage = 0;
  function buildGuidePages() {
    var N = nums();
    return [
      {
        tag: '基础节奏',
        title: '昼夜循环、双模式与操控键位',
        badge: N.night + 's 夜晚 ⇄ 会议 · ' + N.win + ' 分返航',
        points: [
          '每夜 ' + N.night + ' 秒实时行动（做任务、潜行、破坏与救援）；夜尽进入白天会议讨论投票。',
          '人类修满 ' + N.win + ' 分或清出全部内鬼即胜利；人类全灭则内鬼获胜。每人全局限 2 次主动报告。',
          '统一左手键位（支持设置切换 WASD / 点击移动）：[E] 交互/钻道、[Q] 出刀（WASD 兼右键）、[空格] 开枪（WASD 兼左键）、[C] 搜尸、[X] 拖放、[Z] 破坏、[F] 施救、[R] 报告。',
        ],
      },
      {
        tag: '信息与射击',
        title: '视野、声纹、弹道与倒地致盲',
        badge: '亮舱全视 · 30格/s 飞弹 · 强辅助瞄准',
        points: [
          '玩家与 AI 视野完全同源：亮舱整间可见，暗舱靠 7 格 60° 手电锥 + 近身圆；视野外声纹环提示方位。',
          '枪械为 30 格/秒实体飞行弹（射程 8 格、墙门遮挡），带强辅助瞄准：准星 ±25°（贴脸 2.2 格内 ±70°）强力吸附，偏移过大不命中。',
          '倒地致盲规则：被击倒后仍能看清周围动作，但看不到任何人头顶名字，无法直接指认凶手。',
        ],
      },
      {
        tag: '生存与幽灵',
        title: '自救、' + N.stun + 's 瘫痪与幽灵续战',
        badge: '自救 ' + N.selfRev + 's · 瘫痪 ' + N.stun + 's · 幽灵不退场',
        points: [
          '持医疗包可按 [F] 施救队友（' + N.revive + 's）或濒死自救（' + N.selfRev + 's）；救起后均带 ' + N.stun + 's 瘫痪，且自救时医疗包被偷会立刻打断。',
          '人类幽灵：被淘汰后可穿墙继续按 [E] 做任务、修故障，帮队友攒满 ' + N.win + ' 分仍可翻盘。',
          '内鬼幽灵：被放逐或击杀后仍保留全局 1 次「幽灵破坏」（按 [Z]，除中央会议室外）。',
        ],
      },
      {
        tag: '对抗与娱乐',
        title: '内鬼能力、治安与双娱乐模式',
        badge: N.knifeCD + 's 回刀 · ' + N.pipeCD + 's 管道 · 人类守卫核心 / 生化',
        points: [
          '经典/盲鬼：内鬼每 ' + N.knifeCD + 's 回 1 刀，钻道冷却 ' + N.pipeCD + 's；破坏使舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分）。保安扇形区内行凶会被拘留 30s。',
          '人类守卫核心（60/90/120s）：明牌 3v12 无限复活，含医疗包救人、独存加速、飞刀蓄力、物资箱与进化（内鬼一档血量上限 +1）。',
          '生化模式（90/120/150s）：3 僵尸开局感染传染，人类 3/6/9 档进化；剩 2 人触发终极人类（[Q] 3 格横扫 / 长按 [空格] 0.5s 8 发扫射）。',
        ],
      },
    ];
  }

  function ensureTutStyle() {
    if (document.getElementById('tut-style')) return;
    var st = document.createElement('style');
    st.id = 'tut-style';
    st.textContent =
      '#tut-guide-modal{position:fixed;inset:0;z-index:10050;background:rgba(5,7,10,.88);' +
      'display:flex;align-items:center;justify-content:center;padding:16px}' +
      '#tut-guide-modal.hide{display:none}' +
      '.tg-card{position:relative;width:min(680px,95vw);background:linear-gradient(rgba(14,18,24,.86),rgba(10,13,18,.94)),url(\'assets/ui/panel-steel-bg.webp\') repeat;' +
      'background-size:auto,256px 256px;border:1px solid #5C4321;border-radius:2px;' +
      'padding:18px 20px;color:#E5E7EB;box-shadow:0 24px 60px rgba(0,0,0,.75);font-family:inherit}' +
      '.tg-card::before{content:"";display:block;height:8px;margin:-18px -20px 12px;' +
      'background:url(\'assets/ui/frame-bronze-bar.webp\') center/cover no-repeat;border-bottom:1px solid #5C4321}' +
      '.tg-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid #2B333E}' +
      '.tg-head h3{margin:0;font-size:15px;color:#E0B66E;letter-spacing:1px}' +
      '.tg-tabs{display:flex;flex-wrap:wrap;gap:6px}' +
      '.tg-tab{padding:5px 9px;border-radius:2px;border:1px solid #2B333E;background:#151A22;color:#9CA3AF;font-size:11px;cursor:pointer}' +
      '.tg-tab.on{background:#E2AE55;color:#0C0E12;border-color:#E2AE55;font-weight:600}' +
      '.tg-body{padding:14px 0;display:grid;grid-template-columns:1fr 190px;gap:14px;align-items:center}' +
      '@media(max-width:640px){.tg-body{grid-template-columns:1fr}}' +
      '.tg-tag{display:inline-block;padding:2px 8px;border-radius:2px;clip-path:polygon(4px 0,100% 0,100% calc(100% - 4px),calc(100% - 4px) 100%,0 100%,0 4px);background:#151A22;border:1px solid #5C4321;color:#E0B66E;font-size:11px;margin-bottom:6px}' +
      '.tg-title{margin:0 0 8px;font-size:16px;color:#E5E7EB}' +
      '.tg-list{margin:0;padding-left:18px;font-size:12.5px;line-height:1.75;color:#D1D5DB}' +
      '.tg-badgebox{padding:14px 12px;border-radius:2px;border:1px solid #5C4321;background:#0E1217;text-align:center}' +
      '.tg-badgebox small{display:block;font-size:10.5px;color:#9CA3AF;margin-bottom:6px}' +
      '.tg-badgebox b{font-size:12px;color:#E0B66E;line-height:1.5}' +
      '.tg-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:10px;border-top:1px solid #2B333E}' +
      '.tg-btn{padding:7px 12px;border-radius:2px;border:1px solid #2B333E;background:#151A22;color:#E5E7EB;font-size:12px;cursor:pointer}' +
      '.tg-btn.pri{background:#E2AE55;color:#0C0E12;border-color:#E2AE55;font-weight:600}' +
      '#tut-hud{position:fixed;bottom:calc(100px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);z-index:10020;width:min(500px,88vw);' +
      'pointer-events:none;font-family:inherit}' +
      '#tut-hud .th-box{pointer-events:auto;background:linear-gradient(rgba(14,18,24,.90),rgba(10,13,18,.95)),url(\'assets/ui/panel-steel-bg.webp\') repeat;background-size:auto,256px 256px;border:1px solid #5C4321;border-left:3px solid #D4A862;' +
      'border-radius:2px;padding:9px 13px;color:#E5E7EB;box-shadow:0 12px 30px rgba(0,0,0,.6)}' +
      '#tut-hud .th-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}' +
      '#tut-hud .th-step{padding:2px 7px;border-radius:2px;background:rgba(212,168,98,.16);border:1px solid rgba(212,168,98,.48);color:#E0B66E;font-size:10.5px;font-weight:600}' +
      '#tut-hud .th-title{font-size:13px;font-weight:600;color:#E5E7EB;margin-left:6px}' +
      '#tut-hud .th-desc{font-size:12px;line-height:1.6;color:#9CA3AF;margin:0}' +
      '#tut-hud .th-acts{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}' +
      '#tut-hud .th-cond{font-size:11px;color:#D4A862}' +
      '#tut-hud .th-btns{display:flex;gap:6px}' +
      '#tut-hud .th-b{padding:4px 9px;border-radius:2px;border:1px solid #2B333E;background:#151A22;color:#E5E7EB;font-size:11px;cursor:pointer}' +
      '#tut-hud .th-b.pri{background:#E2AE55;color:#0C0E12;border-color:#E2AE55;font-weight:600}';
    document.head.appendChild(st);
  }
  function ensureGuideModal() {
    ensureTutStyle();
    var el = document.getElementById('tut-guide-modal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tut-guide-modal';
    el.className = 'hide';
    el.innerHTML =
      '<div class="tg-card">' +
      '  <div class="tg-head"><h3>新返航录 · 4 页图文指南</h3><div class="tg-tabs" id="tg-tabs"></div></div>' +
      '  <div class="tg-body" id="tg-body"></div>' +
      '  <div class="tg-foot">' +
      '    <div><button type="button" class="tg-btn" id="tg-prev">上一页</button> ' +
      '         <button type="button" class="tg-btn pri" id="tg-next">下一页</button></div>' +
      '    <span id="tg-page" style="font-size:11.5px;color:#8A98AA">1 / 4</span>' +
      '    <div><button type="button" class="tg-btn" id="tg-train">去训练关试玩</button> ' +
      '         <button type="button" class="tg-btn" id="tg-close">关闭</button></div>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el) closeGuide(); });
    el.querySelector('#tg-close').onclick = closeGuide;
    el.querySelector('#tg-prev').onclick = function () { guidePage = (guidePage + 3) % 4; renderGuide(); };
    el.querySelector('#tg-next').onclick = function () { guidePage = (guidePage + 1) % 4; renderGuide(); };
    el.querySelector('#tg-train').onclick = function () {
      closeGuide();
      startTraining();
    };
    return el;
  }

  function renderGuide() {
    var pages = buildGuidePages();
    var p = pages[guidePage];
    var modal = ensureGuideModal();
    var tabs = modal.querySelector('#tg-tabs');
    tabs.innerHTML = pages.map(function (it, idx) {
      return '<button type="button" class="tg-tab' + (idx === guidePage ? ' on' : '') + '" data-gp="' + idx + '">' +
        (idx + 1) + '. ' + it.tag + '</button>';
    }).join('');
    tabs.querySelectorAll('[data-gp]').forEach(function (b) {
      b.onclick = function () { guidePage = +b.getAttribute('data-gp'); renderGuide(); };
    });
    modal.querySelector('#tg-body').innerHTML =
      '<div><span class="tg-tag">' + p.tag + '</span><h4 class="tg-title">' + p.title + '</h4>' +
      '<ul class="tg-list">' + p.points.map(function (pt) { return '<li>' + pt + '</li>'; }).join('') + '</ul></div>' +
      '<div class="tg-badgebox"><small>核心记忆点</small><b>' + p.badge + '</b></div>';
    modal.querySelector('#tg-page').textContent = (guidePage + 1) + ' / ' + pages.length;
  }

  function openGuide(idx) {
    guidePage = Math.max(0, Math.min(3, idx | 0));
    renderGuide();
    ensureGuideModal().classList.remove('hide');
  }
  function closeGuide() {
    var el = document.getElementById('tut-guide-modal');
    if (el) el.classList.add('hide');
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
          cond: '条件：累计移动 3 格',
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
          desc: mob ? '在尸体 ' + N.searchR + ' 格内点 [搜尸] 取证，点 [报告] 拉铃开会（全局限 2 次）。'
                    : '在尸体 ' + N.searchR + ' 格内按 [C] 搜证、[X] 拖放，按 [R] 拉铃开会（全局限 2 次）。',
          cond: '条件：搜尸或进入会议',
          done: function (G) { return G.me._doing === 'search' || !!G.meet; },
        },
      ];
    }
    return [
      {
        title: '潜行与近身视野',
        desc: mvDesc + '；暗区有 3.5 格近身视野，注意避开保安机器人扇形区。',
        cond: '条件：累计移动 3 格',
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
      m.style.cssText = 'position:fixed;inset:0;z-index:10065;background:rgba(5,7,10,.88);display:flex;align-items:center;justify-content:center;padding:16px';
      document.body.appendChild(m);
    }
    var summaryMap = {
      alien: '恭喜完成<b style="color:#F0C674">内鬼左半圈训练</b>！已掌握追杀逃逸、破坏、伪装、拉闸藏尸与打断无人机。',
      alien_medbot: '恭喜完成<b style="color:#F0C674">刀掉医疗无人机</b>专项训练！',
      alien_secbot: '恭喜完成<b style="color:#F0C674">刀掉保安机器人</b>专项训练！',
      self_revive: '恭喜完成<b style="color:#F0C674">倒地自救与 6s 完全瘫痪</b>专项训练！',
      ghost: '恭喜完成<b style="color:#F0C674">幽灵态续战（人类幽灵 & 内鬼幽灵）</b>专项训练！',
      human: '恭喜完成<b style="color:#F0C674">人类右半圈训练</b>！已掌握领单补给、拖尸救援、开枪、躲避、修故障与会议投票。',
    };
    m.innerHTML =
      '<div class="tg-card" style="max-width:440px;text-align:center">' +
      '  <div class="tg-head" style="justify-content:center"><h3>教程结束 · 训练已完成</h3></div>' +
      '  <p style="margin:14px 0 16px;font-size:13.5px;line-height:1.75;color:#D6E0EC">' +
      (summaryMap[track] || summaryMap.human) +
      '  </p>' +
      '  <div class="tg-foot" style="justify-content:center">' +
      '    <button type="button" class="tg-btn pri" id="tdone-home">结束并返回主页</button>' +
      '  </div>' +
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
      m.style.cssText = 'position:fixed;inset:0;z-index:10060;background:rgba(5,7,10,.88);display:flex;align-items:center;justify-content:center;padding:16px';
      document.body.appendChild(m);
    }
    m.innerHTML =
      '<div class="tg-card">' +
      '  <div class="tg-head"><h3>紧急会议 · 小剧情推演</h3><span class="tg-tag">按 R 报告触发</span></div>' +
      '  <div style="padding:12px 0;font-size:13px;line-height:1.75;color:#D6E0EC">' +
      '    <p style="margin:0 0 8px"><b style="color:#F0C674">案发现场：</b>监控室通往中央会议室的走廊发现尸体。</p>' +
      '    <ul class="tg-list">' +
      '      <li><b>线索 1（你的目击）：</b>刚才一进监控室就发生故障，有黑影直接往走廊逃跑。</li>' +
      '      <li><b>线索 2（食堂证言）：</b>1 号船员一直在食堂修机械，有完整不在场证明。</li>' +
      '      <li><b>线索 3（监控回放）：</b>3 号目标曾在监控室与走廊交界徘徊且无任务记录。</li>' +
      '    </ul>' +
      '    <p style="margin:10px 0 6px;color:#E0B66E"><b>请结合线索投票放逐最可疑的目标：</b></p>' +
      '  </div>' +
      '  <div class="tg-foot" style="justify-content:flex-end">' +
      '    <button type="button" class="tg-btn" id="td-v1">投 1 号（食堂船员）</button>' +
      '    <button type="button" class="tg-btn pri" id="td-v3">投 3 号（监控室逃窜者）</button>' +
      '  </div>' +
      '</div>';
    m.querySelector('#td-v1').onclick = function () {
      var p = m.querySelector('p:last-of-type');
      if (p) p.innerHTML = '<b style="color:#FF8A7A">1 号在食堂有完整维修记录！再核对监控室逃跑路线试试。</b>';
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
      m.style.cssText = 'position:fixed;inset:0;z-index:10055;background:rgba(5,7,10,.88);display:flex;align-items:center;justify-content:center;padding:16px';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) { if (e.target === m) closeSubModal(); });
    }
    var items = [
      { track: 'alien_medbot', tag: '内鬼专项', title: '刀掉医疗无人机', desc: '潜入医疗间击毁医疗无人机，瘫痪本夜远程自动救援。' },
      { track: 'alien_secbot', tag: '内鬼专项', title: '保安机器人对抗（3 关）', desc: '不被逮捕下分别用刀、用枪击杀游荡船员，再绕后刀掉保安机器人。' },
      { track: 'self_revive', tag: '人类专项', title: '倒地自救与 6s 完全瘫痪', desc: '领医疗包被击伤后抢在人机拖走前按 [F] 自救，并体验 6 秒完全瘫痪。' },
      { track: 'ghost', tag: '通用专项', title: '幽灵态续战', desc: '体验人类幽灵穿墙修任务与内鬼幽灵全局 1 次幽灵破坏。' },
    ];
    m.innerHTML =
      '<div class="tg-card" style="max-width:560px">' +
      '  <div class="tg-head"><h3>子教程栏目</h3><button type="button" class="tg-btn" id="tsub-close">关闭</button></div>' +
      '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:14px 0">' +
      items.map(function (it) {
        return '<button type="button" class="tg-btn" data-sub="' + it.track + '" style="text-align:left;padding:12px;display:flex;flex-direction:column;gap:5px;border-radius:2px">' +
          '<span class="tg-tag" style="align-self:flex-start;margin:0">' + it.tag + '</span>' +
          '<b style="font-size:13px;color:#E6ECF4">' + it.title + '</b>' +
          '<span style="font-size:11.5px;color:#9BA8B8;line-height:1.5">' + it.desc + '</span>' +
          '</button>';
      }).join('') +
      '  </div>' +
      '</div>';
    m.classList.remove('hide');
    m.style.display = 'flex';
    m.querySelector('#tsub-close').onclick = closeSubModal;
    m.querySelectorAll('[data-sub]').forEach(function (b) {
      b.onclick = function () {
        var tr = b.getAttribute('data-sub');
        closeSubModal();
        startTraining(tr);
      };
    });
  }
  function closeSubModal() {
    var m = document.getElementById('tut-sub-modal');
    if (m) m.style.display = 'none';
  }

  function bindHome() {
    var cfg = loadCfg();
    var chk = document.getElementById('home-auto-guide');
    if (chk) {
      chk.checked = cfg.auto;
      chk.onchange = function () {
        var c = loadCfg();
        c.auto = !!chk.checked;
        if (c.auto) { c.doneHuman = false; c.doneAlien = false; }
        saveCfg(c);
      };
    }
    var btnHuman = document.getElementById('btn-tut-human') || document.getElementById('btn-tut-train');
    if (btnHuman) btnHuman.onclick = function () { startTraining('human'); };
    var btnAlien = document.getElementById('btn-tut-alien');
    if (btnAlien) btnAlien.onclick = function () { startTraining('alien'); };
    var btnSub = document.getElementById('btn-tut-sub');
    if (btnSub) btnSub.onclick = openSubModal;
    var btnGuide = document.getElementById('btn-tut-guide');
    if (btnGuide) btnGuide.onclick = function () { openGuide(0); };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindHome);
  else bindHome();

  global.SKTutorial = {
    openGuide: openGuide,
    closeGuide: closeGuide,
    startTraining: startTraining,
    onReportBody: onReportBody,
    onGameStart: onGameStart,
    onGameStop: onGameStop,
    tick: tick,
  };
})(typeof window !== 'undefined' ? window : globalThis);

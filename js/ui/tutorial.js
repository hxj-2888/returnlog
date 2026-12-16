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

  /* ---------------- 4 页图文指南弹窗 ---------------- */
  var guidePage = 0;
  function buildGuidePages() {
    var N = nums();
    return [
      {
        tag: '基础节奏',
        title: '昼夜循环与双胜利条件',
        badge: N.night + 's 夜晚 ⇄ 会议 · ' + N.win + ' 分返航',
        points: [
          '每夜 ' + N.night + ' 秒实时行动（做任务、潜行、破坏与救援）；夜尽进入白天会议讨论投票。',
          '人类修满 ' + N.win + ' 分或清出全部内鬼即胜利；人类全灭则内鬼获胜。',
          '每人全局仅 2 次主动报告机会，每夜最多 2 场夜会，会议不扣除夜晚时间。',
        ],
      },
      {
        tag: '信息边界',
        title: '视野、手电与声纹环',
        badge: '亮舱全视 · 暗区手电 · ' + N.red + 's 红身',
        points: [
          '玩家与 AI 视野完全同源：亮舱整间可见，暗舱靠 7 格 60° 手电锥 + 近身圆。',
          '视野外的脚步、枪声、刀风、拖拽与管道声会以声纹环提示方位，不显示身份。',
          '内鬼出刀后仅 ' + N.red + 's 红身，且被击倒者在濒死期间看不清周围人头顶名字。',
        ],
      },
      {
        tag: '生存与救援',
        title: '物资链、自救与 ' + N.stun + 's 复苏瘫痪',
        badge: '申请单 → 补给 · 自救 ' + N.selfRev + 's · 瘫痪 ' + N.stun + 's',
        points: [
          '完成任务攒申请单 → 回中央会议室圆桌领单 → 去军械库换子弹 / 医疗间换医疗包。',
          '持有医疗包可施救队友（' + N.revive + 's），濒死且未被拖拽时也能自救（' + N.selfRev + 's）。',
          '无论医疗无人机救起、医疗包施救还是自救，起身后均会带 ' + N.stun + 's 复苏瘫痪（不可移动）。',
        ],
      },
      {
        tag: '对抗规则',
        title: '内鬼能力与机器人治安',
        badge: N.knifeCD + 's 回刀 · ' + N.pipeCD + 's 管道 · ' + N.fault + 's/-' + N.pen + ' 破坏',
        points: [
          '内鬼入夜带 1 把刀，随后每 ' + N.knifeCD + 's 回复 1 把（上限 1）；钻管道冷却 ' + N.pipeCD + 's 且出管短暂加速。',
          '破坏舱室使该舱断电 ' + N.fault + 's 并打断任务，超时未修扣 ' + N.pen + ' 分；停摆无人机不断电、不红身。',
          '保安机器人（HP=1）扇形区内行凶会被拘留 30s；盲鬼局内鬼开局互不相识。',
        ],
      },
    ];
  }

  function ensureTutStyle() {
    if (document.getElementById('tut-style')) return;
    var st = document.createElement('style');
    st.id = 'tut-style';
    st.textContent =
      '#tut-guide-modal{position:fixed;inset:0;z-index:10050;background:rgba(6,9,14,.78);' +
      'display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(6px)}' +
      '#tut-guide-modal.hide{display:none}' +
      '.tg-card{width:min(680px,95vw);background:#101722;border:1px solid #2A3648;border-radius:14px;' +
      'padding:18px 20px;color:#E6ECF4;box-shadow:0 24px 60px rgba(0,0,0,.6);font-family:inherit}' +
      '.tg-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid #222D3D}' +
      '.tg-head h3{margin:0;font-size:15px;color:#F0C674;letter-spacing:1px}' +
      '.tg-tabs{display:flex;flex-wrap:wrap;gap:6px}' +
      '.tg-tab{padding:5px 9px;border-radius:7px;border:1px solid #2A3648;background:#141E2B;color:#9BA8B8;font-size:11px;cursor:pointer}' +
      '.tg-tab.on{background:#F0C674;color:#0B0F16;border-color:#F0C674;font-weight:600}' +
      '.tg-body{padding:14px 0;display:grid;grid-template-columns:1fr 190px;gap:14px;align-items:center}' +
      '@media(max-width:640px){.tg-body{grid-template-columns:1fr}}' +
      '.tg-tag{display:inline-block;padding:2px 8px;border-radius:999px;background:#1A2636;color:#7FD3F0;font-size:11px;margin-bottom:6px}' +
      '.tg-title{margin:0 0 8px;font-size:16px;color:#fff}' +
      '.tg-list{margin:0;padding-left:18px;font-size:12.5px;line-height:1.75;color:#CBD6E4}' +
      '.tg-badgebox{padding:14px 12px;border-radius:10px;border:1px solid #263244;background:#0B1018;text-align:center}' +
      '.tg-badgebox small{display:block;font-size:10.5px;color:#7C8A9B;margin-bottom:6px}' +
      '.tg-badgebox b{font-size:12px;color:#F0C674;line-height:1.5}' +
      '.tg-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:10px;border-top:1px solid #222D3D}' +
      '.tg-btn{padding:7px 12px;border-radius:8px;border:1px solid #2A3648;background:#151F2D;color:#DDE3EC;font-size:12px;cursor:pointer}' +
      '.tg-btn.pri{background:#F0C674;color:#0A0E14;border-color:#F0C674;font-weight:600}' +
      '#tut-hud{position:fixed;top:54px;left:50%;transform:translateX(-50%);z-index:10020;width:min(560px,92vw);' +
      'pointer-events:none;font-family:inherit}' +
      '#tut-hud .th-box{pointer-events:auto;background:rgba(12,18,27,.92);border:1px solid rgba(240,198,116,.55);' +
      'border-radius:11px;padding:10px 13px;color:#E6ECF4;box-shadow:0 12px 30px rgba(0,0,0,.45)}' +
      '#tut-hud .th-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}' +
      '#tut-hud .th-step{padding:2px 7px;border-radius:6px;background:#F0C674;color:#0B0F16;font-size:10.5px;font-weight:700}' +
      '#tut-hud .th-title{font-size:13px;font-weight:600;color:#fff;margin-left:6px}' +
      '#tut-hud .th-desc{font-size:12px;line-height:1.6;color:#C4D0DE;margin:0}' +
      '#tut-hud .th-acts{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}' +
      '#tut-hud .th-cond{font-size:11px;color:#7FD3F0}' +
      '#tut-hud .th-btns{display:flex;gap:6px}' +
      '#tut-hud .th-b{padding:4px 9px;border-radius:6px;border:1px solid #2E3B4E;background:#16202F;color:#DDE3EC;font-size:11px;cursor:pointer}' +
      '#tut-hud .th-b.pri{background:#F0C674;color:#0B0F16;border-color:#F0C674;font-weight:600}';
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

  function startTraining() {
    var go = document.getElementById('home-go');
    if (go && go.disabled) return;
    var roster = (global.SKHome && global.SKHome.roster) ? global.SKHome.roster() : null;
    if (global.SKV3 && global.SKV3.start) global.SKV3.start('tutorial', roster, 'classic');
  }

  /* ---------------- 局内轻引导 & 1 分钟独立训练关 ---------------- */
  var state = null;

  function buildInGameSteps(isAlien) {
    var N = nums();
    var mob = isTouch();
    if (!isAlien) {
      return [
        {
          title: '移动与手电视野',
          desc: mob ? '拖动左下摇杆移动并转动手电方向；留意暗处声纹环提示。'
                    : '点击地面移动，移动鼠标转动手电；亮舱全见，暗舱靠手电与声纹环。',
          cond: '条件：累计移动 3 格',
          done: function (G, st) { return st.moved >= 3; },
        },
        {
          title: '前往维修任务点',
          desc: mob ? '靠近黄色任务点点击右侧 [交互]；若有破坏故障需在 ' + N.fault + 's 内抢修。'
                    : '靠近黄色任务点按 [W] 开始维修；若有破坏故障需在 ' + N.fault + 's 内抢修。',
          cond: '条件：开始或完成 1 次任务',
          done: function (G) { return G.me._doing === 'task' || G.me.tIdx > 0 || G.prog > 0; },
        },
        {
          title: '领申请单与救援',
          desc: mob ? '回会议室圆桌点 [交互] 领单，去医疗间/军械库换包弹；按 [施救]/[自救] 起身后瘫痪 ' + N.stun + 's。'
                    : '回圆桌按 [W] 领单，换包后按 [F] 施救（5s）或濒死自救（' + N.selfRev + 's），起身后瘫痪 ' + N.stun + 's。',
          cond: '条件：领单/换物资或施救 1 次',
          done: function (G) { return (G.me.qual || 0) > 0 || (G.me.medkit || 0) > 0 || (G.me.bullet || 0) > 0 || G.me._doing === 'revive'; },
        },
        {
          title: '搜尸取证与报告',
          desc: mob ? '在尸体 ' + N.searchR + ' 格内点 [搜尸] 取证，点 [报告] 拉铃开会（全局限 2 次）。'
                    : '在尸体 ' + N.searchR + ' 格内按 [S] 搜证，按 [R] 拉铃开会（全局限 2 次）。',
          cond: '条件：搜尸或进入会议',
          done: function (G) { return G.me._doing === 'search' || !!G.meet; },
        },
      ];
    }
    return [
      {
        title: '潜行与近身视野',
        desc: mob ? '拖动左下摇杆移动，暗区有 3.5 格近身视野；避开保安机器人扇形区。'
                  : '点击地面移动，暗区有 3.5 格近身视野；避开保安机器人扇形区。',
        cond: '条件：累计移动 3 格',
        done: function (G, st) { return st.moved >= 3; },
      },
      {
        title: '出刀时机与 ' + N.red + 's 红身',
        desc: mob ? '入夜带 1 刀（' + N.knifeCD + 's 回刀），靠近点 [出刀]，趁 ' + N.red + 's 红身消失前撤离或 [拖尸]。'
                  : '入夜带 1 刀（' + N.knifeCD + 's 回刀），靠近按 [A] 出刀，趁 ' + N.red + 's 红身消失前撤离或 [D] 藏尸。',
        cond: '条件：成功出刀 1 次',
        done: function (G) { return (G.me.knife | 0) < 1 || (G.me.redT || 0) > 0 || (G.stats && G.stats.knives > 0); },
      },
      {
        title: '钻管道快速转移',
        desc: mob ? '站在管道口点 [交互] 瞬移（冷却 ' + N.pipeCD + 's，出管短暂加速），别当面钻管。'
                  : '站在管道口按 [W] 瞬移（冷却 ' + N.pipeCD + 's，出管短暂加速），别当面钻管。',
        cond: '条件：钻管道 1 次',
        done: function (G) { return (G.me._pipeCD || 0) > 0; },
      },
      {
        title: '破坏舱室或停摆无人机',
        desc: mob ? '点 [破坏] 选舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分），或贴近无人机停摆（不红身）。'
                  : '按 [H] 破坏舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分），或贴近无人机停摆（不红身）。',
        cond: '条件：发动 1 次破坏',
        done: function (G) { return !!G.me.sabUsed || !!G.medbotDead || !!G.secbotDead; },
      },
    ];
  }

  function buildTrainingSteps() {
    var N = nums();
    var mob = isTouch();
    return [
      {
        title: '① 维修任务与拿申请单',
        desc: mob ? '跟随船上金色目标圈走到任务点，点右侧 [交互] 完成一次小游戏，攒维修进度与申请单。'
                  : '跟随船上金色目标圈走到任务点，按 [W] 完成一次维修小游戏，攒维修进度与申请单。',
        cond: '目标：完成 1 次任务（或点击下一步跳过）',
        done: function (G) { return G.me.tIdx > 0 || G.prog > 0; },
      },
      {
        title: '② 圆桌领单与开枪射击',
        desc: mob ? '已为你配发测试子弹：瞄准前方靶子点击 [开枪] 击倒对方（正式局需在圆桌领单→军械库换弹）。'
                  : '已为你配发测试子弹：鼠标瞄准前方靶子按 [B] 开枪击倒对方（正式局需圆桌领单→军械库换弹）。',
        cond: '目标：按 [B]/开枪 击中靶子',
        done: function (G) { return (G.me.bullet | 0) < 1; },
      },
      {
        title: '③ 拖拽伤员与施救（' + N.stun + 's 瘫痪）',
        desc: mob ? '靠近伤员点 [拖拽] 移动一段距离再放下，然后点 [施救]（5s）救起并观察 ' + N.stun + 's 复苏瘫痪。'
                  : '靠近伤员按 [D] 拖拽（可拖进医疗间给无人机），再按 [D] 放下并按 [F] 施救，观察 ' + N.stun + 's 瘫痪。',
        cond: '目标：体验拖拽并完成 1 次施救',
        done: function (G) { return !!(G.stats && G.stats.medkitRevives > 0); },
      },
      {
        title: '④ 搜尸取证（' + N.searchR + ' 格小圈）与报案',
        desc: mob ? '贴近靶子 ' + N.searchR + ' 格内点 [搜尸] 查看伤口与时间线；正式局按 [报告] 可拉铃开会。'
                  : '贴近靶子 ' + N.searchR + ' 格内按 [S] 搜尸查看伤口与时间线；正式局按 [R] 可拉铃开会。',
        cond: '目标：完成 1 次搜尸',
        done: function (G) { return G.me._doing === 'search' || G.agents.some(function (x) { return x.searched; }); },
      },
      {
        title: '⑤ 内鬼演练：出刀与钻管道',
        desc: mob ? '已切为内鬼：靠近靶子点 [出刀]（' + N.red + 's 红身/' + N.knifeCD + 's 回刀），再站上管道口点 [交互] 瞬移。'
                  : '已切为内鬼：靠近靶子按 [A] 出刀（' + N.red + 's 红身/' + N.knifeCD + 's 回刀），再站管道口按 [W] 瞬移。',
        cond: '目标：出刀或钻管道各试 1 次',
        done: function (G) { return (G.me._pipeCD || 0) > 0; },
      },
      {
        title: '⑥ 破坏舱室 / 停摆无人机 / 拉闸',
        desc: mob ? '点 [破坏] 选舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分），或去配电室点 [交互] 拉断全船电闸。'
                  : '按 [H] 破坏舱室断电 ' + N.fault + 's（超时 -' + N.pen + ' 分，贴近无人机可停摆），或按 [W] 拉断电闸。',
        cond: '目标：发动 1 次破坏或拉闸',
        done: function (G) { return !!G.me.sabUsed || G.lightState === 2 || !!G.medbotDead || !!G.secbotDead; },
      },
      {
        title: '⑦ 躲避追击与绕掩体脱困（5 秒）',
        desc: '后方内鬼靶子正在追击你！利用移动与掩体拉开距离、练习走位躲避坚持 5 秒即完成全部训练。',
        cond: '存活演练中…',
        done: function (G, st) { return (st.chaseSurvive || 0) >= 5; },
      },
    ];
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
    hud.innerHTML =
      '<div class="th-box">' +
      '  <div class="th-top">' +
      '    <div><span class="th-step">' + (state.isTrain ? '训练 ' : '引导 ') + (state.idx + 1) + ' / ' + total + '</span>' +
      '    <span class="th-title">' + st.title + '</span></div>' +
      '    <button type="button" class="th-b" id="th-exit">' + exitTxt + '</button>' +
      '  </div>' +
      '  <p class="th-desc">' + st.desc + '</p>' +
      '  <div class="th-acts"><span class="th-cond">' + st.cond + '</span>' +
      '    <div class="th-btns">' + roleBtn +
      '      <button type="button" class="th-b" id="th-next">' + nextTxt + '</button>' +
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
    hud.querySelector('#th-next').onclick = function () {
      state.idx++;
      if (state.idx >= state.steps.length) finishTut(G);
      else {
        if (state.isTrain && global.SKV3 && global.SKV3.prepTutorialStage) global.SKV3.prepTutorialStage(state.idx + 1);
        renderHud(G);
      }
    };
  }

  function finishTut(G) {
    if (!state) return;
    if (!state.isTrain) {
      var cfg = loadCfg();
      if (G && G.me && G.me.alien) cfg.doneAlien = true;
      else cfg.doneHuman = true;
      saveCfg(cfg);
    }
    state.closed = true;
    if (state.isTrain && global.SKV3 && global.SKV3.prepTutorialStage) global.SKV3.prepTutorialStage(0);
    var hud = document.getElementById('tut-hud');
    if (hud && hud.parentNode) hud.parentNode.removeChild(hud);
    if (state.isTrain && global.SKV3 && global.SKV3.stop) {
      onGameStop();
      global.SKV3.stop();
    }
  }

  function onGameStart(G) {
    onGameStop();
    if (!G || G.spectMode || G.designMode || G.simMode) return;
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
      idx: 0,
      moved: 0,
      chaseSurvive: 0,
      lastT: performance.now(),
      lx: G.me.x,
      ly: G.me.y,
      steps: isTrain ? buildTrainingSteps() : buildInGameSteps(!!G.me.alien),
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
    if (state.isTrain && state.idx === 6) {
      state.chaseSurvive = (state.chaseSurvive || 0) + dt;
    }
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
    var btnTrain = document.getElementById('btn-tut-train');
    if (btnTrain) btnTrain.onclick = startTraining;
    var btnGuide = document.getElementById('btn-tut-guide');
    if (btnGuide) btnGuide.onclick = function () { openGuide(0); };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindHome);
  else bindHome();

  global.SKTutorial = {
    openGuide: openGuide,
    closeGuide: closeGuide,
    startTraining: startTraining,
    onGameStart: onGameStart,
    onGameStop: onGameStop,
    tick: tick,
  };
})(typeof window !== 'undefined' ? window : globalThis);

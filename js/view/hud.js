/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T3
 * domain    : HUD 与任务列表表现层
 * definedBy : 只读渲染左上角任务清单、顶部进度/人数/电态、底部操作提示条
 * truth     : js/view/hud.js#SKHud
 * verify    : npm test
 * flag      : F
 * note      : P1 从 js/game.js 拆出；只读 G，绝不反向修改判定状态
 * ============================================================== */
(function (global) {
  'use strict';

  const HUD_EL = {};
  function hudEl(id) {
    const cached = HUD_EL[id];
    if (cached && cached.isConnected) return cached;
    return (HUD_EL[id] = document.getElementById(id));
  }

  function hudText(id, v) {
    const el = hudEl(id);
    if (!el) return null;
    const s = String(v);
    if (el.textContent !== s) el.textContent = s;
    return el;
  }

  function renderTaskList(ctx) {
    const G = ctx.getG();
    const M = ctx.M;
    const box = document.getElementById('tasks');
    if (!box || !G) return;
    if ((G.tutorialMode || G.brawlMode || (G.extMode && global.SKModes)) && (!G.me || !G.me.tasks || !G.me.tasks.length)) {
      box.style.display = 'none';
      G.taskKey = G.extMode ? ('ext-' + G.extMode + '-empty') : (G.brawlMode ? 'brawl-empty' : 'tut-empty');
      return;
    }
    box.style.display = '';
    const me = G.me, key = me.tIdx + '|' + me.tasks.join(',');
    if (G.designMode) {
      const dk = 'design|' + M.points.length;
      box.classList.add('design');
      if (G.taskKey === dk) return;
      G.taskKey = dk;
      let h = '<div class="th">设计者 · ' + M.points.length + ' 个任务点全开放</div>';
      M.points.forEach((p, n) => {
        h += '<div class="tr ' + (p.kind === 'hard' ? 'hard' : 'normal') + '">'
          + '<span class="no">' + String(n + 1).padStart(2, '0') + '</span>'
          + '<span class="tag">' + (p.kind === 'hard' ? '高难' : '普通') + '</span>'
          + '<span class="loc">' + ctx.roomNameById(p.room) + '</span>'
          + '<span class="nm">' + p.label + '</span></div>';
      });
      box.innerHTML = h;
      return;
    }
    box.classList.remove('design');
    if (G.taskKey === key) return;
    G.taskKey = key;
    let h = '<div class="th">本局任务 · 目标舱室</div>';
    me.tasks.forEach((ti, n) => {
      const p = M.points[ti];
      if (!p) return;
      const done = n < me.tIdx, now = n === me.tIdx;
      h += '<div class="tr ' + (p.kind === 'hard' ? 'hard' : 'normal') + (done ? ' done' : '') + (now ? ' now' : '') + '">'
        + '<span class="no">' + String(n + 1).padStart(2, '0') + '</span>'
        + '<span class="tag">' + (p.kind === 'hard' ? '高难' : '普通') + '</span>'
        + '<span class="loc">' + ctx.roomNameById(p.room) + '</span>'
        + '<span class="nm">' + p.label + '</span></div>';
    });
    box.innerHTML = h;
  }

  function sync(ctx) {
    if (ctx.isSim()) return;
    const G = ctx.getG();
    if (!G) return;
    const M = ctx.M;
    const WIN_PTS = ctx.winPts;
    const GHOST_TASK_CAP = ctx.ghostTaskCap;
    const spectator = !!G.spectMode;
    let extMeta = null;
    if (G.extMode && global.SKModes) {
      const impl = global.SKModes.get(G.extMode);
      if (impl && typeof impl.hudMeta === 'function') {
        try {
          extMeta = impl.hudMeta({
            G: G,
            M: M,
            cfg: (global.SKSanity && global.SKSanity.MODES_EXT && global.SKSanity.MODES_EXT[G.extMode]) || {},
            roomNameById: ctx.roomNameById
          });
        } catch (_) { extMeta = null; }
      }
    }
    const isEscort = (G.extMode === 'escort');
    const isBrawlLike = !!(G.brawlMode || G.bioMode);
    /* 2026-12-22 热点争夺（control）：隐藏"维修 x/45"进度行与进度条（由模式自己的顶部 HUD 接管） */
    const hideProg = !!(extMeta && extMeta.hideProgress) || isBrawlLike;
    const hudRoot = document.getElementById('hud');
    if (hudRoot) {
      const firstRow = hudRoot.firstElementChild;
      if (firstRow && firstRow.tagName === 'DIV' && !firstRow.id) firstRow.style.display = hideProg ? 'none' : '';
    }
    const barRow = document.getElementById('bar');
    if (barRow) barRow.style.display = hideProg ? 'none' : '';
    const pers = hudEl('personal');
    if (pers) pers.classList.toggle('hide', spectator || isEscort || isBrawlLike || !!(extMeta && extMeta.hidePersonal));
    const tmRow = hudEl('tm-row');
    if (tmRow) tmRow.classList.toggle('hide', isEscort || isBrawlLike || !!(extMeta && extMeta.hideTimer));
    const nightWrap = hudEl('night-wrap');
    if (nightWrap) nightWrap.classList.toggle('hide', isEscort || isBrawlLike || !!(extMeta && extMeta.hideNight));
    const survRow = hudRoot ? hudRoot.querySelector('.surv') : null;
    if (survRow) survRow.classList.toggle('hide', !!(extMeta && extMeta.hideSurv));
    const pgLbl = hudEl('pg-lbl');
    if (pgLbl) {
      const wantLbl = (extMeta && extMeta.progLabel) ? extMeta.progLabel : (isEscort ? '巡检' : '维修');
      if (pgLbl.textContent !== wantLbl) pgLbl.textContent = wantLbl;
    }
    const humLbl = hudEl('hum-lbl');
    if (humLbl) {
      const wantH = (extMeta && extMeta.humLabel) ? extMeta.humLabel : (isEscort ? '护卫方' : '人类');
      if (humLbl.textContent !== wantH) humLbl.textContent = wantH;
    }
    const aliLbl = hudEl('ali-lbl');
    if (aliLbl) {
      const wantA = (extMeta && extMeta.aliLabel) ? extMeta.aliLabel : (isEscort ? '伏击方' : (G.bioMode ? '僵尸' : '内鬼'));
      if (aliLbl.textContent !== wantA) aliLbl.textContent = wantA;
    }
    const pgVal = (extMeta && extMeta.prog != null) ? extMeta.prog : ((extMeta && extMeta.pg != null) ? extMeta.pg : G.prog);
    const pgMaxVal = (extMeta && extMeta.progMax != null) ? extMeta.progMax : ((extMeta && extMeta.max != null) ? extMeta.max : ((extMeta && extMeta.pgmax != null) ? extMeta.pgmax : (isEscort ? 100 : WIN_PTS)));
    hudText('pg', pgVal);
    const pgmax = hudEl('pgmax');
    if (pgmax && pgmax.textContent !== String(pgMaxVal)) pgmax.textContent = pgMaxVal;
    const pgi = hudEl('pgi');
    if (pgi) {
      const pct = pgMaxVal > 0 ? Math.max(0, Math.min(100, (Number(pgVal) || 0) / Number(pgMaxVal) * 100)) : 0;
      const w = pct + '%';
      if (pgi.style.width !== w) pgi.style.width = w;
    }
    const bar = hudEl('bar');
    if (bar) bar.classList.toggle('soon', !G.over && pgMaxVal > 0 && (Number(pgVal) || 0) >= Math.round(Number(pgMaxVal) * 0.75));
    const tmVal = (extMeta && extMeta.timer != null) ? extMeta.timer : ((extMeta && extMeta.tm != null) ? extMeta.tm : ((extMeta && extMeta.timeLeft != null) ? extMeta.timeLeft : G.t));
    hudText('tm', Math.max(0, Number(tmVal) || 0).toFixed(0));
    hudText('nt', G.night);
    const alive = G.agents.filter(a => a.alive).length;
    const hum = G.agents.filter(a => a.alive && !a.alien).length;
    const ali = G.agents.filter(a => a.alive && a.alien).length;
    hudText('alive', alive);
    hudText('hum', hum);
    hudText('ali', ali);
    hudText('dn', (G.dev || G.spectMode) ? G.agents.filter(a => a.downed && a.alive).length : 0);
    hudText('tk', G.me.tIdx);
    hudText('ql', G.me.qual);
    hudText('qp', G.me.qualPending || 0);
    const qh = hudEl('qual-hint');
    if (qh) qh.classList.toggle('hide', !(G.me.qualPending > 0));
    hudText('bl', G.me.bullet);
    hudText('md', G.me.medkit);
    hudText('rp', Math.max(0, G.me.reportLeft | 0));
    const kw = hudEl('knife-wrap');
    const kf = hudEl('kf');
    const showKnife = !!(G.me.alien && G.me.alive && !spectator && !G.designMode);
    if (kw) kw.classList.toggle('hide', !showKnife);
    let knifeTag = '';
    if (showKnife) {
      const lock = ctx.knifeLockLeft ? ctx.knifeLockLeft() : 0;
      const kCount = G.me.knife | 0;
      let kTxt = '', kCol = '';
      if (kCount >= 1) {
        if (lock > 0) {
          kTxt = '禁刀 ' + Math.ceil(lock) + 's';
          kCol = '#F0C674';
          knifeTag = '开夜禁刀 ' + Math.ceil(lock) + 's';
        } else {
          kTxt = kCount > 1 ? ('就绪×' + kCount) : '就绪';
          kCol = '#57DB70';
          knifeTag = kCount > 1 ? ('就绪×' + kCount) : '就绪';
        }
      } else {
        const cd = Math.max(0, Math.ceil(G.me.knifeCD || 0));
        kTxt = '冷却 ' + cd + 's';
        kCol = '#FF8A80';
        knifeTag = '冷却 ' + cd + 's';
      }
      if (kf) {
        hudText('kf', kTxt);
        if (kf.style.color !== kCol) kf.style.color = kCol;
      }
    }
    const mtEl = hudEl('mt');
    if (mtEl) {
      hudText('mt', Math.max(0, (G.nightMeets || 0)));
      const cap = global.SKSanity.MEET.perNight;
      const full = (G.nightMeets || 0) >= cap;
      const col = full ? '#FF8A80' : '';
      if (mtEl.style.color !== col) mtEl.style.color = col;
    }
    const pwr = hudEl('pwr');
    if (pwr) {
      const off = G.lightState === 2;
      hudText('pwr', off ? '全船断电' : (G.powerFixed ? '照明已修复' : '照明正常'));
      pwr.classList.toggle('off', off);
      pwr.classList.toggle('full', !off && G.powerFixed);
    }
    if (spectator || isEscort || isBrawlLike || (extMeta && extMeta.hideTasks)) {
      const tl = document.getElementById('tasks');
      if (tl) tl.innerHTML = '';
    } else renderTaskList(ctx);

    const dl = document.getElementById('dmgline');
    if (dl) {
      if (isEscort || !G.dmg.length) {
        if (!dl.classList.contains('hide')) dl.classList.add('hide');
      } else {
        dl.classList.remove('hide');
        const dtxt = '<b>故障</b> ' + G.dmg.map(d =>
          ctx.roomNameById(d.room) + '「' + d.label + '」 ' + Math.max(0, Math.ceil(d.left)) + 's').join(' · ');
        if (dl.__txt !== dtxt) { dl.__txt = dtxt; dl.innerHTML = dtxt; }
      }
    }
    const roleEl = document.getElementById('role');
    if (roleEl) {
      const BRAWLCFG = (global.SKSanity && global.SKSanity.BRAWL) || {};
      const humanEvoNeedT1 = BRAWLCFG.humanEvoNeedT1 || 5;
      const humanEvoNeedT2 = BRAWLCFG.humanEvoNeedT2 || 8;
      const alienEvoNeedT1 = BRAWLCFG.alienEvoNeedT1 || 4;
      const alienEvoNeedT2 = BRAWLCFG.alienEvoNeedT2 || 6;
      const humanT2Regen = BRAWLCFG.humanT2BulletRegenSec != null ? BRAWLCFG.humanT2BulletRegenSec : 1.5;
      const healKills = BRAWLCFG.killHealKills || 4;
      const extRoleTxt = (extMeta && (extMeta.roleText || extMeta.status || extMeta.role)) ? (extMeta.roleText || extMeta.status || extMeta.role) : null;
      const txt = G.designMode ? '设计者 · 纯净视图 · 世界已冻结' :
        (spectator ? '旁观者 · 不参与对局' :
        (extRoleTxt ? String(extRoleTxt) :
        (G.bioMode
          ? ('生化模式 | '
            + (!G.bioInfected ? ('感染倒计时 ' + Math.max(0, Math.ceil(G.bioInfectT || 0)) + 's') : (G.brawlEndless ? ('无尽 · 已坚持 ' + Math.floor(G.brawlT || 0) + 's') : ('存活 ' + Math.max(0, Math.ceil(G.brawlT || 0)) + '/' + (G.brawlDur || 90) + 's')))
            + ' | 人类 ' + G.agents.filter(a => !a.alien && a.alive && !a.downed).length + '/15 | '
            + (G.me.alien
              ? ('僵尸 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1)
                + (G.brawlFrenzy ? ' · 狂暴+20%' : '')
                + ' · 飞刀 ' + ((G.me._brawlThrowCD || 0) > 0 ? (Math.ceil(G.me._brawlThrowCD) + 's') : '就绪')
                + ((G.me._brawlShield | 0) > 0 ? (' · 护盾×' + G.me._brawlShield) : '')
                + ' · 进化 ' + Math.min(9, G.me._brawlEvo | 0) + '/9'
                + ((G.me._brawlEvo | 0) >= 9 ? '（已满：血3·蓄力不减速）' : ((G.me._brawlEvo | 0) >= 6 ? '（下档9：血3·蓄力不减速）' : ((G.me._brawlEvo | 0) >= 3 ? '（下档6：血2·冷却-20%）' : '（下档3：移速+10%）'))))
              : (G.me._brawlUlt
                ? (function () {
                  const isW = !!(global.SKSettings && global.SKSettings.get && global.SKSettings.get().controlMode === 'wasd');
                  const ak = isW ? '右键/Q' : 'A', sk = isW ? '左键/空格' : 'B';
                  return '终极人类 · 生命 ' + (G.me._brawlHp | 0) + '/5 · 横扫[' + ak + '] '
                    + ((G.me._brawlUltSlashCD || 0) > 0 ? (Math.ceil(G.me._brawlUltSlashCD) + 's') : '就绪(3格/伤3/眩晕2s)')
                    + ' · 扫射[长按' + sk + '] '
                    + ((G.me._brawlBurst && G.me._brawlBurst.left > 0) ? ('扫射中(剩' + G.me._brawlBurst.left + '发)') : ((G.me._brawlBurstCD || 0) > 0 ? (Math.ceil(G.me._brawlBurstCD) + 's') : '就绪(0.5s蓄力·8发/8格)'));
                })()
                : (function () {
                  const evo = G.me._brawlEvo | 0;
                  const bMax = evo >= 3 ? 2 : 1;
                  const bCur = G.me.bullet | 0;
                  const bTxt = bCur + '/' + bMax + (bCur < bMax ? ('(' + Math.max(0, Math.ceil(G.me._brawlBulletT || 0)) + 's+1)') : '(满)');
                  const next = evo >= 9 ? '（已满：3s/发·移速+20%·血2）' : (evo >= 6 ? '（下档9：3s/发·移速+20%·血2）' : (evo >= 3 ? '（下档6：6s/发·回血）' : '（下档3：弹上限2）'));
                  return '人类 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1) + ' · 子弹 ' + bTxt + ' · 进化 ' + Math.min(9, evo) + '/9' + next;
                })())))
          : (G.brawlMode ? ('人鬼大战 | ' + (G.brawlEndless ? ('无尽守卫 · 已坚持 ' + Math.floor(G.brawlT || 0) + 's · 击倒 ' + (G.brawlKills | 0)) : ('存活 ' + Math.max(0, Math.ceil(G.brawlT || 0)) + '/' + (G.brawlDur || 90) + 's')) + ' | 人类 ' + G.agents.filter(a => !a.alien && a.alive && !a.downed).length + '/3 | ' + (G.me.alien ? ((G.brawlFrenzy ? '内鬼 · 狂暴+20%·管道无冷却' : '内鬼 · 无限复活·出刀冷却1.5s') + ' · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1) + ' · 飞刀 ' + ((G.me._brawlThrowCD || 0) > 0 ? (Math.ceil(G.me._brawlThrowCD) + 's') : '就绪') + ((G.me._brawlShield | 0) > 0 ? (' · 护盾×' + G.me._brawlShield) : '') + ' · 冲刺 ' + ((G.me._brawlDashT || 0) > 0 ? ('加速' + Math.ceil(G.me._brawlDashT) + 's') : (((G.me._brawlDashCD || 0) > 0) ? (Math.ceil(G.me._brawlDashCD) + 's') : '就绪')) + ' · 进化 ' + Math.min(alienEvoNeedT2, G.me._brawlEvo | 0) + '/' + alienEvoNeedT2 + ((G.me._brawlEvo | 0) >= alienEvoNeedT2 ? '（已满：血量上限+1·飞刀无冷却·蓄力不减速·冲刺10s）' : ((G.me._brawlEvo | 0) >= alienEvoNeedT1 ? '（一档：血量上限+1）' : ''))) : (G.me.downed && (G.me._brawlRevivesLeft | 0) > 0 ? ('复活中 ' + Math.max(0, Math.ceil(G.me._brawlRespawnT || 0)) + 's') : ('人类 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1) + ' · 子弹 ' + (G.me.bullet | 0) + '/2' + ((G.me.bullet | 0) < 2 ? ('(' + Math.max(0, Math.ceil(G.me._brawlBulletT || 0)) + 's+1)') : '(满)') + ' · 医疗包 ' + (G.me.medkit | 0) + '/2' + ((G.me.medkit | 0) < 2 ? ('(' + Math.max(0, Math.ceil(G.me._brawlMedT || 0)) + 's+1)') : '(满)') + ' · 击杀回血 ' + Math.min(healKills, G.me._brawlKillProg | 0) + '/' + healKills + ((G.me._brawlInvulnT || 0) > 0 ? (' · 无敌' + Math.ceil(G.me._brawlInvulnT) + 's') : '') + ' · 进化 ' + (G.me._brawlEvoDone ? ('已满(回充' + humanT2Regen + 's)') : ((G.me._brawlEvo | 0) + '/' + humanEvoNeedT2 + (G.me._brawlEvoT1 ? '(一档)' : ''))) + ((G.brawlLostHumans | 0) >= 2 ? ' · 独存+40%' : ((G.brawlLostHumans | 0) === 1 ? ' · 独存+20%' : '')) + ' · 复活 ' + (G.me._brawlRevivesLeft | 0) + '/1')))) :
        (ctx.seatNo(G.me) + ' ' + G.me.name + ' · ' + (G.me.alien ? '内鬼' : '人类') +
          (!G.me.alive ? ' · 幽灵' : (G.me.downed ? ' · 濒死' :
          (G.me.detained ? ' · 被擒 ' + Math.max(0, Math.ceil(G.me.detainedT || 0)) + 's' : ''))))))));
      if (roleEl.textContent !== txt) roleEl.textContent = txt;
    }
    const tip = document.getElementById('tip');
    if (tip) {
      let t = G.designMode
        ? (G.sabPick
          ? '破坏选择：点击舱室按钮或按 1–9 直达 · ESC 取消 · 设计者模式不限次数'
          : (G.pipePick
            ? '地道选择：点击出口按钮或按 1–8 直达 · ESC 取消 · 设计者模式无冷却'
            : (G.camView
              ? '监控台：ESC 退出 · 配电室拉闸会切断全部 ' + M.rooms.length + ' 路信号'
              : '设计者纯净：点击穿墙飞行（6.5 格/秒） · E 交互（' + M.points.length + ' 任务点 / ' + M.pipes.length + ' 管道口 / 电闸 / 监控 / 领单 / 补给全开） · Z 破坏 · ESC 暂停')))
        : spectator
        ? '旁观者：点击地面飞行（9 格/秒 · 穿墙 · 全知） · ESC 暂停/设置'
        : (G.sabPick
        ? '破坏选择：点击舱室按钮或按 1–9 直达 · ESC 取消 · 每夜一次'
        : (G.pipePick
          ? '地道选择：点击出口按钮或按 1–8 直达 · ESC 取消 · 内鬼专用'
          : (G.camView
            ? '监控台：ESC 退出 · 配电室拉闸会切断全部 ' + M.rooms.length + ' 路信号'
            : (G.sabTarget && G.me.alien && !G.me.sabUsed
              ? '破坏目标：' + ctx.roomNameById(G.sabTarget.room) + '「' + G.sabTarget.label + '」· 进入舱室自动下手 · 40 秒内可被修复'
              : (!G.me.alive
                ? (function () {
                  const isW = !!(global.SKSettings && global.SKSettings.get && global.SKSettings.get().controlMode === 'wasd');
                  const mv = isW ? 'WASD 穿墙移动' : '点击穿墙移动';
                  return G.me.alien
                    ? '内鬼幽灵：' + mv + ' · ' + (G.alienGhostSabUsed ? '幽灵破坏已用尽' : 'Z 发动幽灵破坏（全局仅一次）') + ' · 不能出刀/报告/投票'
                    : '幽灵态：' + mv + ' · E 维修任务（1.6×，额度 ' + (GHOST_TASK_CAP - (G.me.ghostPts || 0)) + ' 分）· 不能修故障/报告/投票/搜尸';
                })()
                : (G.me.downed
                  ? (G.me.draggedBy != null
                    ? '你已濒死：正在被拖拽（无法自救）'
                    : (G.me.medkit > 0
                      ? (G.me._doing === 'selfRevive'
                        ? '自救中 ' + Math.max(0, G.me.doing || 0).toFixed(1) + 's · 被拖拽会中断'
                        : '你已濒死：按 F 使用医疗包自救（' + ((global.SKSanity && global.SKSanity.STAND && global.SKSanity.STAND.selfRevive) || 12) + 's），或等队友施救/被拖进医疗间')
                      : '你已濒死：等队友 F 施救，或被拖进医疗间'))
                  : (G.me.detained
                    ? '被保安机器人锁住：' + Math.max(0, Math.ceil(G.me.detainedT || 0)) + ' 秒后自动释放 · 不能移动'
                    : (function () {
                      const isWasd = !!(global.SKSettings && global.SKSettings.get && global.SKSettings.get().controlMode === 'wasd');
                      const mv = isWasd ? 'WASD · 瞄准=鼠标' : '点击地面 · 瞄准=鼠标';
                      const kAtk = isWasd ? '右键/Q' : 'Q';
                      const kSht = isWasd ? '左键/空格' : '空格';
                      return G.me.alien
                        ? '移动=' + mv + ' · ' + (G.brawlMode ? 'E短按=加速 / E长按=钻道' : 'E 交互/钻道') + ' · ' + kAtk + ' 出刀(' + (knifeTag || '就绪') + ') · ' + kSht + ' 开枪 · Z 破坏 · R 报告 · C 搜尸 · X 拖/放 · ESC 暂停'
                        : '移动=' + mv + ' · E 交互（多目标按 1-9） · R 报告 · C 搜尸 · X 拖/放 · F 施救 · ' + kSht + ' 开枪' + (G.bioMode && G.me._brawlUlt ? '（长按扫射）/ ' + kAtk + ' 横扫' : '') + ' · ESC 暂停';
                    })())))))));
      const extTipTxt = extMeta && (extMeta.tip || extMeta.objective || extMeta.obj);
      if (!G.designMode && !spectator && !G.sabPick && !G.pipePick && !G.camView && !(G.sabTarget && G.me.alien && !G.me.sabUsed) && extMeta) {
        if (!G.me.alive && extMeta.deadTip) t = String(extMeta.deadTip);
        else if (G.me.downed && extMeta.downedTip) t = String(extMeta.downedTip);
        else if (extTipTxt && (G.me.alive ? (!G.me.downed && !G.me.detained) : !G.me.ghost)) t = String(extTipTxt);
      }
      /* 娱乐模式（人鬼大战 / 生化）自带独立操作说明，不再沿用经典模式的报告/搜尸/拖放提示 */
      if (!G.designMode && !spectator && (G.brawlMode || G.bioMode) && !extMeta) {
        if (!G.me.alive) {
          t = G.bioMode ? '你已被感染 · 观战本局剩余对局' : (G.me.alien ? '等待复活中…' : '你已阵亡 · 等待本局结束');
        } else if (G.me.downed) {
          t = G.bioMode ? '你已倒地 · 等待救援（被僵尸碰到会感染）' : (G.me.alien ? '等待复活中…' : '你已倒地 · 等待队友施救/复活');
        } else if (G.bioMode) {
          t = G.me.alien
            ? '生化模式：感染船员、扩大尸群 · Q 出刀 · 长按出刀键蓄力飞刀 · E 交互 · 拾取物资箱进化'
            : '生化模式：空格 开枪 · 右键/Q 横扫/长按扫射（终极人类） · E 交互 · 拾取物资箱进化 · 撑到倒计时结束';
        } else {
          t = G.me.alien
            ? '人鬼大战：Q 出刀 · 空格 开枪 · 长按出刀键蓄力飞刀 · E 短按冲刺 / 长按钻地道 · 无限复活，击倒全部人类'
            : '人鬼大战：空格 开枪 · E 交互 · 躲开内鬼追杀，活到倒计时结束';
        }
      }
      if (!spectator && !G.designMode && (G.me.stunT || 0) > 0)
        t = '僵直中：' + Math.max(0, Math.ceil(G.me.stunT)) + ' 秒内不能移动 · 仍可交互';
      if (tip.textContent !== t) tip.textContent = t;
      /* 热点模式已移除左下角操作提示条（hideTip）；切回其他模式自动恢复 */
      tip.classList.toggle('hide', !!(extMeta && extMeta.hideTip));
    }
    const dtEl = document.getElementById('dragtag');
    if (dtEl) {
      const want = '拖拽中 · 按 X 或点这里放下';
      if (dtEl.textContent !== want) dtEl.textContent = want;
    }
  }

  global.SKHud = { renderTaskList: renderTaskList, sync: sync, hudText: hudText };
})(window);

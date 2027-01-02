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
    const S = global.SKSanity || {};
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
      /* 左上角信息说明面板：仅推理模式（经典局 trio / 盲鬼局 classic，非教程/非沙盒）保留显示（用户裁定留后门），
         其余所有模式（生化、人鬼大战、热点、爆破、护送等）一律隐藏；右下角状态框则全模式移除。 */
      const isDeductHud = (G.mode === 'trio' || G.mode === 'classic')
        && !G.brawlMode && !G.bioMode && !G.extMode && !G.tutorialMode && !G.designMode;
      hudRoot.style.display = isDeductHud ? '' : 'none';
    }
    const bioVsEl = hudEl('bio-vs');
    if (bioVsEl) {
      const showBv = !!(G.bioMode && !G.designMode && !G.tabBoard);
      const disp = showBv ? 'flex' : 'none';
      if (bioVsEl.style.display !== disp) bioVsEl.style.display = disp;
      if (showBv) {
        const hN = G.agents.filter(a => a && !a.alien && a.alive).length;
        const zN = G.agents.filter(a => a && a.alien).length;
        hudText('bio-vs-hum', hN);
        hudText('bio-vs-zom', zN);
        let subTxt = '';
        if (!G.bioInfected) subTxt = '爆发倒计时 ' + Math.max(0, Math.ceil(G.bioInfectT || 0)) + 's';
        else if (G.brawlEndless) subTxt = '无尽 · 已坚持 ' + Math.floor(G.brawlT || 0) + 's';
        else subTxt = '剩余 ' + Math.max(0, Math.ceil(G.brawlT != null ? G.brawlT : (G.brawlDur || 90))) + 's';
        hudText('bio-vs-sub', subTxt);
      }
    }
    /* 人类守卫核心（brawl，非生化）：顶部常驻倒计时/坚持时间 + 存活人类/击倒计数 */
    const brawlCoreEl = hudEl('brawl-core-hud');
    if (brawlCoreEl) {
      const showBc = !!(G.brawlMode && !G.bioMode && !G.designMode && !G.tabBoard);
      const bcDisp = showBc ? 'flex' : 'none';
      if (brawlCoreEl.style.display !== bcDisp) brawlCoreEl.style.display = bcDisp;
      if (showBc) {
        const _humAlive = G.agents.filter(a => a && !a.alien && a.alive && !a.downed).length;
        const _kills = G.brawlKills | 0;
        const _timeTxt = G.brawlEndless
          ? ('无尽已坚持 ' + Math.floor(G.brawlT || 0) + 's')
          : ('剩余 ' + Math.max(0, Math.ceil(G.brawlT != null ? G.brawlT : (G.brawlDur || 90))) + 's');
        hudText('brawl-core-txt', _timeTxt + ' · 存活人类 ' + _humAlive + ' / 击倒 ' + _kills);
      }
    }
    if (hudRoot) {
      const firstRow = hudRoot.firstElementChild;
      if (firstRow && firstRow.tagName === 'DIV' && !firstRow.id) firstRow.style.display = hideProg ? 'none' : '';
    }
    const barRow = document.getElementById('bar');
    if (barRow) barRow.style.display = hideProg ? 'none' : '';
    /* 局内左上角 #hud 内一行轻提示 + 暂停菜单同步显示当前 AI 难度组合，不新增遮挡块 */
    const sAi = (global.SKSettings && global.SKSettings.get) ? global.SKSettings.get() : null;
    if (sAi) {
      const lblAi = (v) => (v === 'low' ? '低' : (v === 'high' ? '高' : '中'));
      const enL = lblAi(sAi.enemyAiDiff), alL = lblAi(sAi.allyAiDiff);
      hudText('aidiff-val', '敌' + enL + '/友' + alL);
      hudText('p-aidiff', '敌' + enL + ' / 友' + alL);
    }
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
    const showKnife = !!(G.me.alien && G.me.alive && !spectator && !G.designMode && G.extMode !== 'control' && G.extMode !== 'demolition' && G.extMode !== 'escort');
    if (kw) kw.classList.toggle('hide', !showKnife);
    let knifeTag = '';
    if (showKnife) {
      const lock = ctx.knifeLockLeft ? ctx.knifeLockLeft() : 0;
      const kCount = G.me.knife | 0;
      let kTxt = '', kCol = '';
      if (kCount >= 1) {
        if (lock > 0) {
          kTxt = '禁刀 ' + Math.ceil(lock) + 's';
          kCol = SKPal.sand;
          knifeTag = '开夜禁刀 ' + Math.ceil(lock) + 's';
        } else {
          kTxt = kCount > 1 ? ('就绪×' + kCount) : '就绪';
          kCol = SKPal.sand;
          knifeTag = kCount > 1 ? ('就绪×' + kCount) : '就绪';
        }
      } else {
        const cd = Math.max(0, Math.ceil(G.me.knifeCD || 0));
        kTxt = '冷却 ' + cd + 's';
        kCol = SKPal.sandDim;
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
      const col = full ? SKPal.red : '';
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
              ? (function () {
                  const _BIO = S.BIO || {};
                  const zn1 = _BIO.zombieEvoNeed1 || 2, zn2 = _BIO.zombieEvoNeed2 || 5, zn3 = _BIO.zombieEvoNeed3 || 8;
                  const evo = G.me._brawlEvo | 0;
                  const evoTxt = evo >= zn3 ? '（已满：300血·免控·命中回血·飞刀追踪）'
                    : (evo >= zn2 ? ('（下档' + zn3 + '：300血·免控·命中回血·追踪）')
                    : (evo >= zn1 ? ('（下档' + zn2 + '：200血·飞刀5s·冲刺10s·蓄力不减速）')
                    : ('（下档' + zn1 + '：移速+10%·飞刀' + (_BIO.zombieEvo1KnifeSpeed || 20) + '米/秒）')));
                  return '僵尸 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1)
                    + (G.brawlFrenzy ? ' · 狂暴+20%' : '')
                    + ' · 飞刀 ' + ((G.me._brawlThrowCD || 0) > 0 ? (Math.ceil(G.me._brawlThrowCD) + 's') : '就绪')
                    + ((G.me._brawlShield | 0) > 0 ? (' · 护盾×' + G.me._brawlShield) : '')
                    + ' · 进化 ' + Math.min(zn3, evo) + '/' + zn3 + evoTxt;
                })()
              : (G.me._brawlUlt
                ? (function () {
                  const rRel = Math.max(0, G.me._rifleReloadT || 0);
                  const nCD = Math.max(0, G.me._bioHeroNadeCD || 0);
                  const _BIO = S.BIO || {};
                  return '人类英雄 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1000)
                    + ' · 超级步枪 ' + (rRel > 0 ? ('换弹 ' + rRel.toFixed(1) + 's') : ((G.me._rifleMag | 0) + '/∞'))
                    + ' · 手雷[G/2] ' + (nCD > 0 ? (Math.ceil(nCD) + 's') : ('就绪(' + (_BIO.ultGrenadeMinDmg || 100) + '~' + (_BIO.ultGrenadeMaxDmg || 205) + '伤·击退)'))
                    + ' · 击杀回血 ' + Math.min(3, G.me._brawlKillProg | 0) + '/3';
                })()
                : (function () {
                  const econ0 = global.SKWeaponEcon;
                  const isR0 = !!(econ0 && econ0.isRifleMode && econ0.isRifleMode(G));
                  const _bag = G.me._throwBag || {};
                  const _upg = G.me._bioUpg || { dmg: 0, hp: 0, spd: 0 };
                  const bTxt = isR0
                    ? ((G.me._rifleMag | 0) + '/' + (G.me._rifleReserve | 0) + ' · 副' + (G.me._pistolAmmo | 0) + ' · 积分 ' + (G.me._credits | 0))
                    : ((G.me.bullet | 0) + '/1');
                  const cmul = (isR0 && econ0.getCreditMul) ? econ0.getCreditMul(G, G.me) : 1;
                  return '人类 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1) + ' · 弹药 ' + bTxt
                    + (cmul > 1.001 ? ('（积分×' + cmul.toFixed(1) + '）') : '')
                    + ' · 投掷 雷' + (_bag.grenade | 0) + '/火' + (_bag.molotov | 0) + '/烟' + (_bag.smoke | 0)
                    + ' · 升级 伤' + (_upg.dmg | 0) + '/2 血' + (_upg.hp | 0) + '/2 速' + (_upg.spd | 0) + '/2'
                    + ' · 击杀回血 ' + Math.min(3, G.me._brawlKillProg | 0) + '/3'
                    + ((G.me._brawlInvulnT || 0) > 0 ? (' · 无敌' + Math.ceil(G.me._brawlInvulnT) + 's') : '');
                })())))
          : (G.brawlMode ? ('人类守卫核心 | ' + (G.brawlEndless ? ('无尽守卫 · 已坚持 ' + Math.floor(G.brawlT || 0) + 's · 击倒 ' + (G.brawlKills | 0)) : ('存活 ' + Math.max(0, Math.ceil(G.brawlT || 0)) + '/' + (G.brawlDur || 90) + 's')) + ' | 人类 ' + G.agents.filter(a => !a.alien && a.alive && !a.downed).length + '/3 | ' + (G.me.alien ? ((G.brawlFrenzy ? '内鬼 · 狂暴+20%·管道无冷却' : '内鬼 · 无限复活·出刀冷却1.5s') + ' · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1) + ' · 飞刀 ' + ((G.me._brawlThrowCD || 0) > 0 ? (Math.ceil(G.me._brawlThrowCD) + 's') : '就绪') + ((G.me._brawlShield | 0) > 0 ? (' · 护盾×' + G.me._brawlShield) : '') + ' · 冲刺 ' + ((G.me._brawlDashT || 0) > 0 ? ('加速' + Math.ceil(G.me._brawlDashT) + 's') : (((G.me._brawlDashCD || 0) > 0) ? (Math.ceil(G.me._brawlDashCD) + 's') : '就绪')) + ' · 进化 ' + Math.min(alienEvoNeedT2, G.me._brawlEvo | 0) + '/' + alienEvoNeedT2 + ((G.me._brawlEvo | 0) >= alienEvoNeedT2 ? '（已满：血量上限+1·飞刀无冷却·蓄力不减速·冲刺10s）' : ((G.me._brawlEvo | 0) >= alienEvoNeedT1 ? '（一档：血量上限+1）' : ''))) : (G.me.downed && (G.me._brawlRevivesLeft | 0) > 0 ? ('复活中 ' + Math.max(0, Math.ceil(G.me._brawlRespawnT || 0)) + 's') : ('人类 · 生命 ' + (G.me._brawlHp | 0) + '/' + (G.me._brawlHpMax || 1) + ' · 步枪 ' + (G.me._rifleMag | 0) + '/' + (G.me._rifleReserve | 0) + ' · 副枪 ' + (G.me._pistolAmmo | 0) + ' · 积分 ' + (G.me._credits | 0) + ' · 医疗包 ' + (G.me.medkit | 0) + '/2' + ((G.me.medkit | 0) < 2 ? ('(' + Math.max(0, Math.ceil(G.me._brawlMedT || 0)) + 's+1)') : '(满)') + ' · 击杀回血 ' + Math.min(healKills, G.me._brawlKillProg | 0) + '/' + healKills + ((G.me._brawlInvulnT || 0) > 0 ? (' · 无敌' + Math.ceil(G.me._brawlInvulnT) + 's') : '') + ' · 进化 ' + (G.me._brawlEvoDone ? '已满' : ((G.me._brawlEvo | 0) + '/' + humanEvoNeedT2 + (G.me._brawlEvoT1 ? '(一档)' : ''))) + ((G.brawlLostHumans | 0) >= 2 ? ' · 独存+40%' : ((G.brawlLostHumans | 0) === 1 ? ' · 独存+20%' : '')) + ' · 复活 ' + (G.me._brawlRevivesLeft | 0) + '/1')))) :
        (ctx.seatNo(G.me) + ' ' + G.me.name + ' · ' + (G.extMode === 'demolition'
          ? ((G.me.alien ? '反叛军' : '建制军') + ((G.modeState && (G.me.alien ? 'red' : 'blue') === G.modeState.atkSide) ? '进攻方' : '防守方'))
          : (G.me.alien ? '内鬼' : '人类')) +
          (!G.me.alive ? ' · 幽灵' : (G.me.downed ? ' · 濒死' :
          (G.me.detained ? ' · 被擒 ' + Math.max(0, Math.ceil(G.me.detainedT || 0)) + 's' : ''))))))));
      if (roleEl.textContent !== txt) roleEl.textContent = txt;
    }
    /* #tip 彻底隐藏，不在画面堆积冗余按键注释 */
    const tip = document.getElementById('tip');
    if (tip) {
      if (tip.textContent !== '') tip.textContent = '';
      tip.classList.add('hide');
    }
    syncTacticalHud(ctx, G, extMeta);
    /* V4.7 全屏战备背包（B）：仅按 B 主动打开（阵亡倒计时不再自动弹出），独立模块 100vw × 100vh */
    if (global.SKBackpackOverlay && typeof global.SKBackpackOverlay.sync === 'function') {
      global.SKBackpackOverlay.sync(ctx, G);
    }
    const dtEl = document.getElementById('dragtag');
    if (dtEl) {
      const want = '拖拽中 · 按 X 或点这里放下';
      if (dtEl.textContent !== want) dtEl.textContent = want;
    }
  }

  /* 工业风格技能图标 SVG（硬边线条，无荧光） */
  const TAC_ICONS = {
    shoot: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="7"/><line x1="12" y1="17" x2="12" y2="22"/><line x1="2" y1="12" x2="7" y2="12"/><line x1="17" y1="12" x2="22" y2="12"/></svg>',
    knife: '<svg viewBox="0 0 24 24"><polygon points="19 3 21 5 11 15 7 15 7 11 19 3"/><line x1="7" y1="15" x2="4" y2="18"/><line x1="3" y1="17" x2="7" y2="21"/></svg>',
    med: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',
    interact: '<svg viewBox="0 0 24 24"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/><rect x="9.5" y="9.5" width="5" height="5"/></svg>',
    pipe: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16"/><line x1="7" y1="8" x2="17" y2="8"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="7" y1="16" x2="17" y2="16"/></svg>',
    dash: '<svg viewBox="0 0 24 24"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10"/></svg>',
    sabotage: '<svg viewBox="0 0 24 24"><polygon points="12 3 22 20 2 20"/><line x1="12" y1="10" x2="12" y2="14"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    burst: '<svg viewBox="0 0 24 24"><line x1="3" y1="7" x2="19" y2="7"/><line x1="5" y1="12" x2="21" y2="12"/><line x1="3" y1="17" x2="19" y2="17"/></svg>',
    throwable: '<svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="6"/><path d="M12 8V5l3-2"/><line x1="9" y1="14" x2="15" y2="14"/></svg>',
    rifle: '<svg viewBox="0 0 24 24"><line x1="2" y1="11" x2="22" y2="11"/><polyline points="6 11 4 16 7 16 9 11"/><polyline points="12 11 13 17 15 17 14 11"/><line x1="16" y1="9" x2="19" y2="9"/></svg>',
    pistol: '<svg viewBox="0 0 24 24"><polyline points="4 9 19 9 19 12 11 12 9 18 6 18 8 12 4 12 4 9"/></svg>',
    molotov: '<svg viewBox="0 0 24 24"><path d="M10 3h4v4l3 4v9H7v-9l3-4V3z"/><path d="M12 13c1.5 1.5 1.5 3.5 0 4.5-1.5-1-1.5-3 0-4.5z"/></svg>',
    smoke: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="8" height="12"/><line x1="10" y1="5" x2="14" y2="5"/><line x1="8" y1="12" x2="16" y2="12"/></svg>'
  };

  function _slotIconHtml(s) {
    const fb = TAC_ICONS[s.icon] || TAC_ICONS.interact;
    if (s.img) {
      return '<img src="' + s.img + '" alt="' + s.label + '" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'block\';">' +
        '<span style="display:none;line-height:0">' + fb + '</span>';
    }
    return fb;
  }

  /* 商店按钮内嵌 PC 白色键帽（label 形如 [Z]双弹匣 100） */
  function _setBuyBtnLabel(bEl, label) {
    if (bEl.__pcLabel === label) return;
    bEl.__pcLabel = label;
    const m = /^\[([A-Za-z])\](.*)$/.exec(String(label || ''));
    bEl.innerHTML = m ? ('<span class="pc-keycap">' + m[1] + '</span>' + m[2]) : String(label || '');
  }

  function _bindEconShopButtons(ctx) {
    const btns = hudEl('tac-econ-btns');
    if (!btns || btns.__boundEcon) return;
    btns.__boundEcon = true;
    btns.__ctxRef = ctx;
    btns.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-buy]') : null;
      if (!btn || btn.disabled) return;
      ev.stopPropagation();
      const cRef = btns.__ctxRef;
      const G = cRef && typeof cRef.getG === 'function' ? cRef.getG() : null;
      const econ = global.SKWeaponEcon;
      if (!G || !G.me || G.spectMode || G.over || !econ) return;
      const me = G.me;
      const buy = btn.getAttribute('data-buy');
      if (global.SKV3 && typeof global.SKV3.quickBuy === 'function') {
        const qRes = global.SKV3.quickBuy(buy);
        if (qRes && qRes.ok && (buy === 'grenade' || buy === 'molotov' || buy === 'smoke')) {
          me._ctrlNades = me._nadeAmmo != null ? (me._nadeAmmo | 0) : ((me._ctrlNades | 0) + 1);
          me._throwType = buy;
          me._wantThrowType = buy;
        }
        return;
      }
      let res = null;
      if (buy === 'ammo' && typeof econ.buyAmmo === 'function') {
        res = econ.buyAmmo(G, me);
      } else if (buy === 'supplies' && typeof econ.buySupplies === 'function') {
        res = econ.buySupplies(G, me);
      } else if (buy === 'armor' && typeof econ.buyArmor === 'function') {
        res = econ.buyArmor(G, me);
      } else if ((buy === 'grenade' || buy === 'molotov' || buy === 'smoke') && typeof econ.buyThrowable === 'function') {
        res = econ.buyThrowable(G, me, buy);
        if (res && res.ok) {
          me._ctrlNades = me._nadeAmmo != null ? (me._nadeAmmo | 0) : ((me._ctrlNades | 0) + 1);
          me._throwType = buy;
          me._wantThrowType = buy;
        }
      }
      if (res && res.ok) {
        if (typeof global.SKHudToast === 'function') {
          let _msg = '购买成功（剩余积分 ' + (res.credits | 0) + '）';
          if (buy === 'ammo') _msg = '两个弹匣 +' + (res.gained | 0) + ' 发（剩余积分 ' + (res.credits | 0) + '）';
          else if (buy === 'supplies') _msg = '道具补齐：伤害与战术道具各 +1（剩余积分 ' + (res.credits | 0) + '）';
          else if (buy === 'armor') _msg = '护甲板 +' + (res.added | 0) + '（' + (res.plates | 0) + '/2 层 · 剩余积分 ' + (res.credits | 0) + '）';
          global.SKHudToast(_msg);
        }
      }
    });
  }

  function _fmtCd(sec) {
    if (sec >= 10) return Math.ceil(sec) + 's';
    if (sec >= 1) return Math.ceil(sec) + 's';
    return sec.toFixed(1) + 's';
  }

  function syncTacticalHud(ctx, G, extMeta) {
    const root = hudEl('tac-hud');
    if (!root) return;
    const isMob = typeof document !== 'undefined' && document.documentElement.dataset.mobile === '1';
    /* 所有对局模式（经典、控制/热点、护送、乱斗、生化、探险）均稳定显示主状态栏 */
    const hide = !G || !G.me || !!G.spectMode || !!G.designMode || !!G.camView || !!G.tabBoard || isMob;
    root.classList.toggle('hide', hide);
    if (hide) {
      const _pb0 = document.getElementById('pc-hint-bar'); if (_pb0) _pb0.classList.add('hide');
      const _ch0 = document.getElementById('pc-context-hint'); if (_ch0) _ch0.classList.add('hide');
      const _rl0 = document.getElementById('tac-reload-hint'); if (_rl0) _rl0.classList.add('hide');
      return;
    }

    const me = G.me;
    const S = global.SKSanity || {};
    const BRW = S.BRAWL || {};
    const EXT = S.MODES_EXT || {};
    const extCfg = (G.extMode && EXT[G.extMode]) || {};
    const isControl = (G.extMode === 'control' || G.extMode === 'demolition');
    const isEscort = G.extMode === 'escort';
    const econ = global.SKWeaponEcon;
    const isRifleMode = !!(econ && typeof econ.isRifleMode === 'function' && econ.isRifleMode(G));
    /* 积分商店开关：护送模式正式接入步枪弹道，但彻底隐藏积分与 Z/X/C/V 兑换 UI */
    const isShopOn = !!(econ && typeof econ.isShopEnabled === 'function' ? econ.isShopEnabled(G) : (isRifleMode && !isEscort));
    /* V4.7 PC 低存在感白色操作提示：仅持枪人类/护卫显示；打开全屏背包时让位；移动端由 CSS 强制隐藏 */
    const _bpOpen = !!(global.SKBackpackOverlay && SKBackpackOverlay.isOpen());
    const _pcShow = isRifleMode && !me.alien && !me._isVip && !_bpOpen;
    const _pcBar = document.getElementById('pc-hint-bar');
    if (_pcBar) _pcBar.classList.toggle('hide', !_pcShow);
    const _pcCtx = document.getElementById('pc-context-hint');
    if (_pcCtx) _pcCtx.classList.toggle('hide', !(_pcShow && me.alive && !me.downed && me._nadeCharge));
    /* 护送模式：护卫方与伏击方均使用步枪弹药读数与槽位（博士不持枪） */
    const useRifleHud = isRifleMode && !me._isVip && (isControl || isEscort || (!me.alien && !(G.bioMode && me._brawlUlt)));
    const activeW = (me._activeSlot && me._activeSlot >= 3 && me._activeSlot <= 5)
      ? me._activeSlot
      : (me._weaponSlot === 2 ? 2 : 1);
    const isWasd = !!(global.SKSettings && global.SKSettings.get && global.SKSettings.get().controlMode === 'wasd');
    const kShot = isWasd ? 'LMB' : 'Space';
    const kAtk = isWasd ? 'RMB' : 'Q';

    /* 1. 左侧生命与资源读数（兼容 _brawlHp / _extHp / hp 全模式实时刷新） */
    const hpLbl = hudEl('tac-hp-lbl');
    const hpVal = hudEl('tac-hp-val');
    const hpPips = hudEl('tac-hp-pips');
    const hpMaxRaw = me._brawlHpMax > 0
      ? me._brawlHpMax
      : (me._extHpMax > 0 ? me._extHpMax : (me.hpMax > 0 ? me.hpMax : 0));
    const hasHp = (G.brawlMode || G.bioMode || hpMaxRaw > 0);
    if (hasHp) {
      const hpMax = Math.max(1, (hpMaxRaw || 1) | 0);
      const hpRaw = me._brawlHp != null ? me._brawlHp : (me._extHp != null ? me._extHp : (me.hp != null ? me.hp : hpMax));
      const hpCur = Math.max(0, Math.min(hpMax, Math.round(hpRaw)));
      const lowHp = hpMax > 10 ? (hpCur / hpMax <= 0.3) : (hpCur <= 1);
      if (hpLbl && hpLbl.textContent !== '生命') hpLbl.textContent = '生命';
      const hvTxt = hpCur + '/' + hpMax;
      if (hpVal) {
        if (hpVal.textContent !== hvTxt) hpVal.textContent = hvTxt;
        hpVal.classList.toggle('danger', lowHp);
      }
      if (hpPips) {
        const pipCap = Math.min(8, hpMax);
        const pipOn = hpMax > 8 ? Math.ceil((hpCur / hpMax) * pipCap) : hpCur;
        /* V4.8 护甲板：血条右侧追加蓝色护甲段（每层 15 护盾，最多 2 层；只减不回复） */
        const armHpNow = Math.max(0, Math.round(Number(me._armorHp) || 0));
        const armCfgP = (econ && typeof econ.armorCfg === 'function') ? econ.armorCfg() : { perPlate: 15, maxPlates: 2 };
        const armLayers = armHpNow > 0 ? Math.min(armCfgP.maxPlates, Math.ceil(armHpNow / armCfgP.perPlate)) : 0;
        const pKey = pipCap + '|' + pipOn + '|' + (lowHp ? '1' : '0') + '|a' + armLayers + '|' + armHpNow;
        if (hpPips.__pk !== pKey || hpPips.children.length !== (pipCap + armLayers)) {
          hpPips.__pk = pKey;
          let ph = '';
          for (let i = 0; i < pipCap; i++) {
            ph += '<i class="tac-hp-pip' + (i < pipOn ? (lowHp ? ' low' : ' on') : '') + '"></i>';
          }
          for (let ai = 0; ai < armLayers; ai++) {
            ph += '<i class="tac-hp-pip armor on" title="护甲 ' + armHpNow + '"></i>';
          }
          hpPips.innerHTML = ph;
        }
        hpPips.style.display = '';
      }
    } else {
      const stLbl = me.alien ? (G.bioMode ? '僵尸' : '内鬼') : '人类';
      const stVal = !me.alive ? '幽灵' : (me.downed ? '濒死' : (me.detained ? '被擒' : '存活'));
      if (hpLbl && hpLbl.textContent !== stLbl) hpLbl.textContent = stLbl;
      if (hpVal) {
        if (hpVal.textContent !== stVal) hpVal.textContent = stVal;
        hpVal.classList.toggle('danger', !me.alive || !!me.downed || !!me.detained);
      }
      if (hpPips && hpPips.style.display !== 'none') hpPips.style.display = 'none';
    }

    const bCur = me.bullet | 0;
    const mCur = me.medkit | 0;
    const qCur = me.qual | 0;
    const bMax = isControl
      ? (extCfg.bulletMax != null ? extCfg.bulletMax : 4)
      : (isEscort
        ? (me.alien ? (extCfg.ambushBulletMax != null ? extCfg.ambushBulletMax : 2) : (extCfg.bulletMax != null ? extCfg.bulletMax : 2))
        : (G.bioMode ? ((me._brawlEvo | 0) >= 3 ? 2 : 1) : (G.brawlMode ? 2 : 0)));
    const mMax = G.brawlMode && !G.bioMode ? 2 : 0;
    if (G.bioMode && me._brawlUlt) {
      hudText('tac-ammo', (me._rifleMag | 0) + '/∞');
    } else if (useRifleHud) {
      if (activeW === 2) {
        const _secSpecHud = (econ && typeof econ.getSecondarySpec === 'function') ? econ.getSecondarySpec(G, me) : null;
        const _secMagMax = (_secSpecHud && _secSpecHud.magMax) ? _secSpecHud.magMax : 8;
        hudText('tac-ammo', (me._pistolAmmo | 0) + '/' + _secMagMax);
      } else if (activeW >= 3 && activeW <= 5) {
        const _tid = activeW === 3 ? 'grenade' : (activeW === 4 ? 'molotov' : 'smoke');
        const _tnm = activeW === 3 ? '手雷' : (activeW === 4 ? '燃烧瓶' : '烟雾弹');
        const _bag = me._throwBag || {};
        const _left = (_bag[_tid] != null) ? (_bag[_tid] | 0)
          : ((me._throwType === _tid) ? ((me._nadeAmmo != null ? me._nadeAmmo : me._ctrlNades) | 0) : 0);
        hudText('tac-ammo', _tnm + ' ' + _left);
      } else {
        hudText('tac-ammo', (me._rifleMag | 0) + '/' + (me._rifleReserve | 0));
      }
    } else {
      hudText('tac-ammo', bMax > 0 ? (bCur + '/' + bMax) : bCur);
    }
    hudText('tac-med', mMax > 0 ? (mCur + '/' + mMax) : mCur);
    const qWrap = hudEl('tac-qual-wrap');
    const showQual = !(G.brawlMode || G.bioMode || G.extMode);
    if (qWrap) qWrap.style.display = showQual ? '' : 'none';
    if (showQual) hudText('tac-qual', qCur);

    /* 2. 右侧工业技能槽（每个槽位挂载 cd-ring-frame.webp 底框 + 单顺时针扇形冷却） */
    const slots = [];
    const aliveReady = !!(me.alive && !me.downed && !me.detained);

    if (useRifleHud) {
      /* 试点模式统一 5 槽位：[1]步枪 · [2]手枪 · [3]手雷 · [4]燃烧弹 · [5]烟雾弹；
         护送模式无商店：护卫方 [1]步枪/[2]手枪/[F]医疗包/[E]交互，伏击方 [1]步枪/[2]手枪/[3]手雷(5s 恢复)/[E]钻管道 */
      const wCfg = (S.WEAPON_ECON) || {};
      const rCfg = wCfg.rifle || {};
      const rMag = me._rifleMag | 0;
      const rRes = me._rifleReserve | 0;
      const rRelT = Math.max(0, me._rifleReloadT || 0);
      const rRelDur = Math.max(0.1, me._rifleReloadDur || rCfg.reloadSec || 1.6);
      const pAmmo = me._pistolAmmo | 0;
      const bag = me._throwBag || {};
      const heldT = me._throwType || 'grenade';
      const fallbackNade = me._nadeAmmo != null ? (me._nadeAmmo | 0) : (me._ctrlNades | 0);
      const cntOf = function (tid) {
        if (bag[tid] != null) return Math.max(0, bag[tid] | 0);
        return heldT === tid ? Math.max(0, fallbackNade) : 0;
      };
      const cG = cntOf('grenade');
      const cM = cntOf('molotov');
      const cS = cntOf('smoke');
      /* V4.4+ 槽位名/图标按玩家实际装备读取（主武器 smg/shotgun/lmg/dmr 不再写死「步枪」） */
      const _econW = (S.WEAPON_ECON) || {};
      const _wid = (econ && typeof econ.getPrimaryId === 'function') ? econ.getPrimaryId(G, me) : 'rifle';
      const _sid = (econ && typeof econ.getSecondaryId === 'function') ? econ.getSecondaryId(G, me) : 'pistol';
      const _pSp = (_econW.primaries && _econW.primaries[_wid]) || {};
      const _sSp = (_econW.secondaries && _econW.secondaries[_sid]) || {};
      /* 弹匣 ≤ 25% 时在弹药读数旁淡入 [R] 换弹（换弹中 / 备弹为 0 不提示） */
      const _rlHint = document.getElementById('tac-reload-hint');
      if (_rlHint) {
        const _pMagMax = Number(_pSp.magMax) || 0;
        const _magNow = me._rifleMag | 0;
        const _showRl = _pcShow && aliveReady && activeW === 1 && _pMagMax > 0 && _magNow > 0 && _magNow <= _pMagMax * 0.25 && (me._rifleReserve | 0) > 0 && (me._rifleReloadT || 0) <= 0;
        _rlHint.classList.toggle('hide', !_showRl);
      }
      const _pName = _pSp.shortName || _pSp.name || '主武器';
      const _sName = _sSp.shortName || _sSp.name || '副武器';
      const _artIcon = function (id, fb) {
        const A = global.SKWeaponArt;
        const sl = (A && typeof A.getSlot === 'function') ? A.getSlot(id) : null;
        return (sl && sl.icon) || fb;
      };
      const _throwName = function (id, fb) {
        const T = (S.THROWABLES && S.THROWABLES[id]) || null;
        return (T && (T.shortName || T.name)) || fb;
      };

      slots.push({
        id: 'rifle', key: '1', label: _pName, icon: 'rifle', img: _artIcon(_wid, 'assets/weapons/rifle.webp'),
        cd: rRelT, cdMax: Math.max(rRelT, rRelDur),
        state: !aliveReady ? 'empty' : (rRelT > 0 ? 'cooling' : ((rMag > 0 || rRes > 0) ? 'ready' : 'empty')),
        active: activeW === 1,
        count: rMag + '/' + rRes
      });
      slots.push({
        id: 'pistol', key: '2', label: _sName, icon: 'pistol', img: _artIcon(_sid, 'assets/weapons/pistol.webp'),
        cd: 0, cdMax: 1,
        state: !aliveReady ? 'empty' : (pAmmo > 0 ? 'ready' : 'empty'),
        active: activeW === 2,
        count: String(pAmmo)
      });
      if (isEscort) {
        if (me.alien) {
          /* 伏击方：[3] 手雷（每 4 秒恢复 1 颗，上限 2；有 1 颗即可投掷，无需等第 2 颗；仅 0 颗时显示恢复环形倒计时） */
          const gMax = extCfg.ambushNadeMax != null ? extCfg.ambushNadeMax : 2;
          const gRegen = Math.max(0.5, extCfg.ambushNadeRegenSec != null ? extCfg.ambushNadeRegenSec : 4);
          const gReady = cG > 0;
          const gCd = gReady ? 0 : Math.max(0, me._nadeRegenT != null ? me._nadeRegenT : gRegen);
          slots.push({
            id: 'throw_grenade', key: '3', label: '手雷', icon: 'throwable', img: 'assets/grenade-sprite.webp',
            cd: gCd, cdMax: gRegen,
            state: !aliveReady ? 'empty' : (gReady ? 'ready' : 'cooling'),
            active: activeW === 3,
            count: String(cG)
          });
          const pCD = Math.max(0, me._pipeCD || 0);
          const pMax = (S.PIPE && S.PIPE.cooldown) || 20;
          slots.push({
            id: 'pipe', key: 'E', label: '钻道', icon: 'pipe',
            cd: pCD, cdMax: Math.max(0.1, Math.max(pCD, pMax)),
            state: !aliveReady ? 'empty' : (pCD > 0 ? 'cooling' : 'ready'),
            count: ''
          });
        } else {
          /* 护卫方：保留医疗包 [F] 与交互 [E] */
          slots.push({
            id: 'medkit', key: 'F', label: me.downed ? '自救' : '治疗', icon: 'med',
            cd: 0, cdMax: 1,
            state: !me.alive ? 'empty' : (mCur > 0 ? 'ready' : 'empty'),
            count: mCur > 0 ? String(mCur) : ''
          });
          slots.push({
            id: 'interact', key: 'E', label: '交互', icon: 'interact',
            cd: 0, cdMax: 1,
            state: aliveReady ? 'ready' : 'empty',
            count: ''
          });
        }
      } else {
        slots.push({
          id: 'throw_grenade', key: '3', label: _throwName('grenade', '手雷'), icon: 'throwable', img: 'assets/grenade-sprite.webp',
          cd: 0, cdMax: 1,
          state: !aliveReady ? 'empty' : (cG > 0 ? 'ready' : 'empty'),
          active: activeW === 3,
          count: cG > 0 ? String(cG) : '0'
        });
        slots.push({
          id: 'throw_molotov', key: '4', label: _throwName('molotov', '燃烧瓶'), icon: 'molotov', img: 'assets/molotov-sprite-blue.webp',
          cd: 0, cdMax: 1,
          state: !aliveReady ? 'empty' : (cM > 0 ? 'ready' : 'empty'),
          active: activeW === 4,
          count: cM > 0 ? String(cM) : '0'
        });
        slots.push({
          id: 'throw_smoke', key: '5', label: _throwName('smoke', '烟雾弹'), icon: 'smoke', img: 'assets/smoke-sprite.webp',
          cd: 0, cdMax: 1,
          state: !aliveReady ? 'empty' : (cS > 0 ? 'ready' : 'empty'),
          active: activeW === 5,
          count: cS > 0 ? String(cS) : '0'
        });
      }
    } else if (G.bioMode && me._brawlUlt) {
      /* 生化模式人类英雄：仅保留 [1] 超级步枪 + [G/2] 手雷，其余技能全部削出 */
      const BIO = S.BIO || {};
      const rMag = me._rifleMag | 0;
      const rRelT = Math.max(0, me._rifleReloadT || 0);
      const rRelDur = Math.max(0.1, me._rifleReloadDur || BIO.ultRifleReloadSec || 1.5);
      const nadeCD = Math.max(0, me._bioHeroNadeCD || 0);
      const nadeMax = Math.max(0.1, BIO.ultGrenadeCD || 3.0);
      const activeW = (me._activeSlot === 2) ? 2 : 1;
      slots.push({
        id: 'super_rifle', key: '1', label: '超级步枪', icon: 'rifle', img: 'assets/weapons/rifle.webp',
        cd: rRelT, cdMax: Math.max(rRelT, rRelDur),
        state: !aliveReady ? 'empty' : (rRelT > 0 ? 'cooling' : 'ready'),
        active: activeW === 1,
        count: rMag + '/∞'
      });
      slots.push({
        id: 'bio_grenade', key: '2/G', label: '手雷', icon: 'throwable', img: 'assets/grenade-sprite.webp',
        cd: nadeCD, cdMax: nadeMax,
        state: !aliveReady ? 'empty' : (nadeCD > 0 ? 'cooling' : 'ready'),
        active: activeW === 2,
        count: nadeCD > 0 ? '' : '∞'
      });
    } else if ((G.brawlMode || G.bioMode) && me.alien) {
      /* 生化僵尸 / 人鬼大战内鬼：不改按键，把 E 的「短按加速 / 长按出管道」拆开单独画进底部技能栏，
         避免只有一个槽位导致玩家不知道还有加速技能；去掉对僵尸/内鬼无意义的「开枪」槽。 */
      const BIOB = S.BIO || {};
      const swingCD = Math.max(0, me._brawlSwingCD || 0);
      const swingMax = G.bioMode ? (BIOB.knifeSwingCD || 1.5) : (BRW.knifeSwingCD || 1.5);
      slots.push({
        id: 'melee_knife', key: kAtk, label: '点按出刀', icon: 'knife',
        cd: swingCD, cdMax: Math.max(0.1, swingMax),
        state: !aliveReady ? 'empty' : (swingCD > 0 ? 'cooling' : 'ready'),
        count: ''
      });
      const thCD = Math.max(0, me._brawlThrowCD || 0);
      let thMax = BRW.knifeThrowCD || 10;
      if (G.bioMode) {
        thMax = (me._brawlEvo | 0) >= (BIOB.zombieEvoNeed2 || 5)
          ? (BIOB.zombieEvo2KnifeThrowCD != null ? BIOB.zombieEvo2KnifeThrowCD : 5)
          : (BRW.knifeThrowCD || 10);
      }
      slots.push({
        id: 'throw_knife', key: kAtk, label: '长按飞刀', icon: 'knife',
        cd: thCD, cdMax: Math.max(0.1, thMax),
        state: !aliveReady ? 'empty' : (thCD > 0 ? 'cooling' : 'ready'),
        count: (me._brawlShield | 0) > 0 ? ('盾' + me._brawlShield) : ''
      });
      const dCD = Math.max(0, me._brawlDashCD || 0);
      let dMax = BRW.alienDashCDSec != null ? BRW.alienDashCDSec : 15;
      if (G.bioMode && (me._brawlEvo | 0) >= (BIOB.zombieEvoNeed2 || 5)) {
        dMax = BIOB.zombieEvo2DashCD != null ? BIOB.zombieEvo2DashCD : 10;
      } else if (!G.bioMode && (me._brawlEvo | 0) >= (BRW.alienEvoNeedT2 || 6)) {
        dMax = BRW.alienDashEvolvedCDSec != null ? BRW.alienDashEvolvedCDSec : 10;
      }
      const dashActive = (me._brawlDashT || 0) > 0;
      slots.push({
        id: 'dash', key: 'E', label: dashActive ? '加速中' : '短按加速', icon: 'dash',
        cd: dCD, cdMax: Math.max(0.1, dMax),
        state: !aliveReady ? 'empty' : (dCD > 0 ? 'cooling' : 'ready'),
        count: ''
      });
      const pCD = Math.max(0, me._pipeCD || 0);
      const pMax = G.brawlFrenzy ? 0.5 : ((S.PIPE && S.PIPE.cooldown) || 20);
      slots.push({
        id: 'pipe', key: 'E', label: '长按出管道', icon: 'pipe',
        cd: pCD, cdMax: Math.max(0.1, Math.max(pCD, pMax)),
        state: !aliveReady ? 'empty' : (pCD > 0 ? 'cooling' : 'ready'),
        count: ''
      });
    } else {
      /* 经典推理 / 护送：保持原有简洁槽位 */
      {
        let shCD = Math.max(0, me._shotCD || me.shotCD || 0);
        let shMax = (S.SHOT && S.SHOT.cooldown) || 1.2;
        if (isEscort && bMax > 0 && bCur < bMax && (me._bulletRegenT || 0) > 0) {
          shCD = Math.max(0, me._bulletRegenT || 0);
          shMax = me.alien
            ? (extCfg.ambushBulletRegenSec != null ? extCfg.ambushBulletRegenSec : 5)
            : (extCfg.bulletRegenSec != null ? extCfg.bulletRegenSec : 5);
        }
        slots.push({
          id: 'shoot', key: kShot, label: '开枪', icon: 'shoot',
          cd: shCD, cdMax: Math.max(0.1, shMax),
          state: !aliveReady ? 'empty' : (shCD > 0 ? 'cooling' : (bCur > 0 ? 'ready' : 'empty')),
          count: bCur > 0 ? String(bCur) : ''
        });
      }

      if (me.alien) {
        if (G.brawlMode || G.bioMode) {
          const thCD = Math.max(0, me._brawlThrowCD || 0);
          const thMax = BRW.alienThrowCD || 8;
          slots.push({
            id: 'throw', key: kAtk, label: '飞刀', icon: 'knife',
            cd: thCD, cdMax: Math.max(0.1, thMax),
            state: !aliveReady ? 'empty' : (thCD > 0 ? 'cooling' : 'ready'),
            count: (me._brawlShield | 0) > 0 ? ('盾' + me._brawlShield) : ''
          });
        } else {
          const lock = ctx.knifeLockLeft ? Math.max(0, ctx.knifeLockLeft()) : 0;
          const kCount = me.knife | 0;
          const kMaxCD = (isEscort && extCfg.knifeCooldownSec != null)
            ? extCfg.knifeCooldownSec
            : ((S.KNIFE && S.KNIFE.cooldown) || 60);
          const kLockMax = (S.KNIFE && S.KNIFE.startLock) || 15;
          let kCD = 0, kCDMax = kMaxCD;
          if (kCount >= 1 && lock > 0) { kCD = lock; kCDMax = Math.max(lock, kLockMax); }
          else if (kCount < 1) { kCD = Math.max(0, me.knifeCD || 0); kCDMax = Math.max(kCD, kMaxCD); }
          slots.push({
            id: 'knife', key: kAtk, label: lock > 0 ? '禁刀' : '出刀', icon: 'knife',
            cd: kCD, cdMax: Math.max(0.1, kCDMax),
            state: !aliveReady ? 'empty' : (kCD > 0 ? 'cooling' : (kCount >= 1 ? 'ready' : 'empty')),
            count: kCount > 1 ? ('×' + kCount) : ''
          });
        }
      }

      if (!me.alien || mCur > 0) {
        let mCD = 0, mCDMax = 1;
        if (G.brawlMode && !G.bioMode && !me.alien && mCur <= 0 && (me._brawlMedT || 0) > 0) {
          mCD = Math.max(0, me._brawlMedT || 0);
          mCDMax = Math.max(mCD, BRW.medRegenSec || 12);
        }
        slots.push({
          id: 'medkit', key: 'F', label: me.downed ? '自救' : '治疗', icon: 'med',
          cd: mCD, cdMax: Math.max(0.1, mCDMax),
          state: !me.alive ? 'empty' : (mCD > 0 ? 'cooling' : (mCur > 0 ? 'ready' : 'empty')),
          count: mCur > 0 ? String(mCur) : ''
        });
      }

      if (me.alien && G.brawlMode && !G.bioMode) {
        const dCD = Math.max(0, me._brawlDashCD || 0);
        const dMax = BRW.alienDashCD || 12;
        slots.push({
          id: 'dash', key: 'E', label: (me._brawlDashT || 0) > 0 ? '加速' : '冲刺', icon: 'dash',
          cd: dCD, cdMax: Math.max(0.1, dMax),
          state: !aliveReady ? 'empty' : (dCD > 0 ? 'cooling' : 'ready'),
          count: ''
        });
      } else if (me.alien) {
        const pCD = Math.max(0, me._pipeCD || 0);
        const pMax = (S.PIPE && S.PIPE.cooldown) || 20;
        slots.push({
          id: 'pipe', key: 'E', label: '钻道', icon: 'pipe',
          cd: pCD, cdMax: Math.max(0.1, Math.max(pCD, pMax)),
          state: !aliveReady ? 'empty' : (pCD > 0 ? 'cooling' : 'ready'),
          count: ''
        });
      } else {
        slots.push({
          id: 'interact', key: 'E', label: '交互', icon: 'interact',
          cd: 0, cdMax: 1,
          state: aliveReady ? 'ready' : 'empty',
          count: ''
        });
      }

      if (me.alien && !G.brawlMode && !G.bioMode && !G.extMode) {
        const used = me.alive ? !!me.sabUsed : !!G.alienGhostSabUsed;
        slots.push({
          id: 'sabotage', key: 'Z', label: used ? '已破坏' : '破坏', icon: 'sabotage',
          cd: 0, cdMax: 1,
          state: used ? 'empty' : 'ready',
          count: ''
        });
      }
    }

    /* 3. 试点模式右侧：积分余额与一键快捷兑换微按钮（仅 isShopEnabled 模式显示；护送模式彻底隐藏） */
    const econSep = hudEl('tac-econ-sep');
    const econBox = hudEl('tac-econ');
    const allowShopAgent = !(econ && typeof econ.isAgentShopAllowed === 'function') || econ.isAgentShopAllowed(G, me);
    const showShopUi = !!(useRifleHud && isShopOn && allowShopAgent);
    if (econSep) econSep.classList.toggle('hide', !showShopUi);
    if (econBox) econBox.classList.toggle('hide', !showShopUi);
    if (showShopUi) {
      _bindEconShopButtons(ctx);
      const credits = Math.max(0, Math.floor(me._credits || 0));
      hudText('tac-credits', credits);
      const shopCfg = (S.WEAPON_ECON && S.WEAPON_ECON.shop) || {};
      const magCost = shopCfg.magPackCost != null ? shopCfg.magPackCost : 100;
      const supCost = shopCfg.supplyCost != null ? shopCfg.supplyCost : 100;
      const armCost = shopCfg.armorCost != null ? shopCfg.armorCost : 100;
      const rResMax = (S.WEAPON_ECON && S.WEAPON_ECON.rifle && S.WEAPON_ECON.rifle.reserveMax) || 80;
      const btnsWrap = hudEl('tac-econ-btns');
      if (btnsWrap) {
        const btnList = btnsWrap.children;
        if (G.bioMode && econ && typeof econ.buyBioBundle === 'function') {
          /* 生化商城：Z 补给包 50 / X 伤害 100 / C 血量 100 / V 移速 100（点击复用 SKV3.quickBuy） */
          const bCfg = (S.WEAPON_ECON && S.WEAPON_ECON.bio) || {};
          const upgCost = bCfg.upgCost != null ? bCfg.upgCost : 100;
          const bundleCost = bCfg.bundleCost != null ? bCfg.bundleCost : 50;
          const upgMax = bCfg.upgMax != null ? bCfg.upgMax : 2;
          const bMax = bCfg.reserveMax || 60, mMax = bCfg.magMax || 20;
          const upg = me._bioUpg || {};
          const bag = me._throwBag || {};
          const bagMiss = ['grenade', 'molotov', 'smoke'].some(k => (bag[k] | 0) < 1);
          const bundleFull = (me._rifleReserve | 0) >= bMax && (me._rifleMag | 0) >= mMax && !bagMiss;
          const defs = [
            { buy: 'ammo', label: '[Z]补给 ' + bundleCost, title: '按 Z 购买补给包：备弹 +20 并补满三栏投掷物（' + bundleCost + ' 积分）', cost: bundleCost, maxed: bundleFull },
            { buy: 'upgDmg', label: '[X]伤害 ' + upgCost + ((upg.dmg | 0) >= upgMax ? ' 满' : ''), title: '按 X 强化伤害：单发 +' + (bCfg.upgDmg || 5) + '（' + upgCost + ' 积分，上限 ' + upgMax + ' 次）', cost: upgCost, maxed: (upg.dmg | 0) >= upgMax },
            { buy: 'upgHp', label: '[C]血量 ' + upgCost + ((upg.hp | 0) >= upgMax ? ' 满' : ''), title: '按 C 强化血量：上限 +' + (bCfg.upgHp || 60) + '（' + upgCost + ' 积分，上限 ' + upgMax + ' 次）', cost: upgCost, maxed: (upg.hp | 0) >= upgMax },
            { buy: 'upgSpd', label: '[V]移速 ' + upgCost + ((upg.spd | 0) >= upgMax ? ' 满' : ''), title: '按 V 强化移速：移速 +10%（' + upgCost + ' 积分，上限 ' + upgMax + ' 次）', cost: upgCost, maxed: (upg.spd | 0) >= upgMax }
          ];
          for (let bi = 0; bi < btnList.length && bi < defs.length; bi++) {
            const bEl = btnList[bi], d = defs[bi];
            bEl.style.display = '';
            if (bEl.getAttribute('data-buy') !== d.buy) bEl.setAttribute('data-buy', d.buy);
            _setBuyBtnLabel(bEl, d.label);
            if (bEl.title !== d.title) bEl.title = d.title;
            const canBuy = aliveReady && credits >= d.cost && !d.maxed;
            bEl.disabled = !canBuy;
            bEl.classList.toggle('can-buy', canBuy);
            /* 禁用态统一由 .is-locked 样式类接管（颜色走 tokens.css，禁止在 JS 里写裸色值） */
            bEl.classList.toggle('is-locked', !canBuy);
          }
        } else {
          /* V4.8 积分商城三件套（统一 100 积分）：Z 两个弹匣 / X 道具补齐（伤害+战术各 1）/ C 护甲板（+15 不可回复护盾，最多 2 层）；V 隐藏占位 */
          const lId = (econ && typeof econ.resolveThrowType === 'function') ? econ.resolveThrowType(me, 'lethal') : (me._lethalId || 'grenade');
          const tId = (econ && typeof econ.resolveThrowType === 'function') ? econ.resolveThrowType(me, 'tactical') : (me._tacticalId || 'smoke');
          const tName = (id) => ((econ && econ.THROW_NAMES && econ.THROW_NAMES[id]) || id);
          const pName = (me._primaryId && S.WEAPON_ECON && S.WEAPON_ECON.primaries && S.WEAPON_ECON.primaries[me._primaryId] && (S.WEAPON_ECON.primaries[me._primaryId].shortName || S.WEAPON_ECON.primaries[me._primaryId].name)) || '主武器';
          const _armCfg = (econ && typeof econ.armorCfg === 'function') ? econ.armorCfg() : { perPlate: 15, maxPlates: 2 };
          const _armMax = _armCfg.perPlate * _armCfg.maxPlates;
          const _armHp = me._armorHp | 0;
          const _armorOk = ((me._extHpMax != null && me._extHpMax > 0) ? me._extHpMax : ((me._brawlHpMax || 100))) >= 50;
          const _bagNow = me._throwBag || {};
          const _supFull = (_bagNow[lId] | 0) >= 2 && (_bagNow[tId] | 0) >= 2;
          const defs = [
            { buy: 'ammo', label: '[Z]双弹匣 ' + magCost, title: '按 Z 购买两个弹匣：主武器备弹 +2×弹匣容量（不足溢出到当前弹匣，' + magCost + ' 积分）', cost: magCost, maxed: ((me._rifleReserve | 0) >= rResMax && (me._rifleMag | 0) >= ((econ && econ.getRifleSpec ? econ.getRifleSpec(G, me).magMax : 20) || 20)) },
            { buy: 'supplies', label: '[X]道具补齐 ' + supCost, title: '按 X 补齐' + tName(lId) + '与' + tName(tId) + '各 1 件（' + supCost + ' 积分，各上限 2）', cost: supCost, maxed: _supFull },
            { buy: 'armor', label: '[C]护甲板 ' + armCost, title: '按 C 补齐护甲板：+15 不可回复额外护盾，最多 2 层（' + armCost + ' 积分，当前 ' + _armHp + '/' + _armMax + '）', cost: armCost, maxed: (_armHp >= _armMax || !_armorOk) },
            { buy: 'cancel', label: '', title: '', hide: true }
          ];
          for (let bi = 0; bi < btnList.length; bi++) {
            const bEl = btnList[bi];
            const d = defs[bi] || { buy: bEl.getAttribute('data-buy'), label: bEl.textContent, title: bEl.title, hide: true };
            bEl.style.display = d.hide ? 'none' : '';
            if (d.hide) { bEl.disabled = true; continue; }
            if (bEl.getAttribute('data-buy') !== d.buy) bEl.setAttribute('data-buy', d.buy);
            _setBuyBtnLabel(bEl, d.label);
            if (bEl.title !== d.title) bEl.title = d.title;
            const canBuy = aliveReady && credits >= d.cost && !d.maxed;
            bEl.disabled = !canBuy;
            bEl.classList.toggle('can-buy', canBuy);
            /* 禁用态统一由 .is-locked 样式类接管（颜色走 tokens.css，禁止在 JS 里写裸色值） */
            bEl.classList.toggle('is-locked', !canBuy);
          }
        }
      }
    }

    const wrap = hudEl('tac-slots');
    if (!wrap) return;
    wrap.classList.toggle('z-slots', !!((G.brawlMode || G.bioMode) && me.alien));
    /* 槽位点击 = 对应快捷键（护送伏击方点击第 3 槽切手雷 / 各模式点击槽位切枪与道具） */
    if (!wrap.__slotClickBound) {
      wrap.__slotClickBound = true;
      wrap.addEventListener('mousedown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.tac-slot')) {
          ev.stopPropagation();
        }
      });
      wrap.addEventListener('click', function (ev) {
        const el = ev.target && ev.target.closest ? ev.target.closest('.tac-slot') : null;
        if (!el) return;
        const sid = el.getAttribute('data-slot');
        if (typeof ctx.slotAction === 'function' && ctx.slotAction(sid)) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        const KEYMAP = {
          rifle: '1', pistol: '2', throw_grenade: '3', throw_molotov: '4', throw_smoke: '5',
          medkit: 'f', interact: 'e', pipe: 'e', shoot: ' '
        };
        const k = KEYMAP[sid];
        if (!k) return;
        ev.preventDefault();
        ev.stopPropagation();
        try {
          const code = (k === ' ' ? 'Space' : ('Key' + k.toUpperCase()));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: code, bubbles: true }));
          if (k === ' ') {
            window.dispatchEvent(new KeyboardEvent('keyup', { key: k, code: code, bubbles: true }));
          }
        } catch (_) {}
      });
    }
    const sk = slots.map(s => s.id + ':' + s.key + ':' + s.icon + ':' + (s.img || '')).join('|');
    if (wrap.__sk !== sk || wrap.children.length !== slots.length) {
      wrap.__sk = sk;
      wrap.innerHTML = slots.map(s =>
        '<div class="tac-slot" data-slot="' + s.id + '">' +
          '<span class="tac-key">' + s.key + '</span>' +
          '<span class="tac-cnt hide"></span>' +
          '<span class="tac-ico">' + _slotIconHtml(s) + '</span>' +
          '<span class="tac-lbl">' + s.label + '</span>' +
          '<i class="tac-cd-sweep"></i>' +
          '<span class="tac-cd-num"></span>' +
        '</div>'
      ).join('');
    }

    const nodes = wrap.children;
    for (let i = 0; i < slots.length && i < nodes.length; i++) {
      const s = slots[i];
      const el = nodes[i];
      const wantCls = 'tac-slot ' + s.state + (s.active ? ' active' : '');
      if (el.className !== wantCls) el.className = wantCls;
      const cntEl = el.children[1];
      if (cntEl) {
        const hideCnt = !s.count;
        cntEl.classList.toggle('hide', hideCnt);
        if (!hideCnt && cntEl.textContent !== s.count) cntEl.textContent = s.count;
      }
      const lblEl = el.children[3];
      if (lblEl && lblEl.textContent !== s.label) lblEl.textContent = s.label;
      const swEl = el.children[4];
      const numEl = el.children[5];
      if (s.state === 'cooling' && s.cd > 0) {
        const ratio = Math.max(0, Math.min(1, s.cd / Math.max(0.1, s.cdMax)));
        const deg = (ratio * 360).toFixed(1) + 'deg';
        if (swEl) swEl.style.setProperty('--cd-deg', deg);
        const txt = _fmtCd(s.cd);
        if (numEl && numEl.textContent !== txt) numEl.textContent = txt;
      } else {
        if (swEl) swEl.style.setProperty('--cd-deg', '0deg');
        if (numEl && numEl.textContent !== '') numEl.textContent = '';
      }
    }
  }

  global.SKHud = { renderTaskList: renderTaskList, sync: sync, hudText: hudText };
})(window);

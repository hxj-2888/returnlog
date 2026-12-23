#!/usr/bin/env node
/* 新返航录 · 落地模式自动化冒烟与对齐门禁（control 热点争夺 + escort 护送 VIP）
 * --------------------------------------------------------------------------
 * 用法：
 *   node tests/smoke-modes.cjs                  # 默认各跑 2 局短跑 + 静态对齐检查
 *   node tests/smoke-modes.cjs --games 3 --sec 25
 *   node tests/smoke-modes.cjs --mode control   # 只跑单个模式
 *
 * 特点：
 *   - 零外部新依赖（复用 playwright-core）
 *   - 不往 tests/reports/ 写产物，不污染工作区
 *   - 任一断言失败即打印明细并 exit 1，可直接接入 CI/发布前检查
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + ROOT.replace(/\\/g, '/') + '/index.html?test';

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return (i >= 0 && process.argv[i + 1] != null) ? process.argv[i + 1] : def;
}

const MODE_ARG = arg('mode', 'all');
const TARGET_MODES = MODE_ARG === 'all' ? ['control', 'escort'] : [MODE_ARG];
const GAMES = Math.max(1, parseInt(arg('games', '2'), 10) || 2);
const SIM_SEC = Math.max(5, parseFloat(arg('sec', '20')) || 20);
const DT = 0.1;
const BASE_SEED = (parseInt(arg('seed', '20261221'), 10) >>> 0);

let passCount = 0;
let failCount = 0;
const failures = [];

function check(cond, name, detail) {
  if (cond) {
    passCount++;
    console.log('  PASS  ' + name + (detail ? '  (' + detail + ')' : ''));
  } else {
    failCount++;
    const msg = name + (detail ? '  (' + detail + ')' : '');
    failures.push(msg);
    console.log('  FAIL  ' + msg);
  }
}

function runStaticChecks() {
  console.log('\n[1/2] 静态配置与硬编码检查');
  const legacyRoomRe = /中转大厅|中转站|中转舱|中转间/;
  for (const m of TARGET_MODES) {
    const modeFile = path.join(ROOT, 'js', 'modes', m + '.js');
    check(fs.existsSync(modeFile), m + ' 模式文件存在', path.relative(ROOT, modeFile));
    if (fs.existsSync(modeFile)) {
      const src = fs.readFileSync(modeFile, 'utf8');
      const hit = src.match(legacyRoomRe);
      check(!hit, m + ' 无遗留「中转*」硬编码', hit ? hit[0] : '0 命中');
    }
  }
}

function loadPlaywright() {
  const cands = [process.env.PLAYWRIGHT_CORE, 'playwright-core'].filter(Boolean);
  for (const c of cands) {
    try { return require(c); } catch (_) {}
  }
  throw new Error('未找到 playwright-core，请先安装或设置 PLAYWRIGHT_CORE');
}

async function runBrowserChecks() {
  console.log('\n[2/2] 无头浏览器真局短跑（' + TARGET_MODES.join(' / ') + ' · 各 ' + GAMES + ' 局 × ' + SIM_SEC + 's）');
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const pageErrors = [];
  const consoleErrors = [];

  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => pageErrors.push(e.message || String(e)));
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
    await page.click('[data-role="spect"]');
    await page.click('#home-go');
    await page.waitForFunction(() => !!(window.SKV3 && window.SKV3._t && window.SKV3._t.assets && window.SKV3._t.assets().base && window.SKSanity && window.SKBotBase && window.SKModes), null, { timeout: 30000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      try { window.SKV3.setSfxVolume(0); } catch (_) {}
      const g = window.SKV3._t.G && window.SKV3._t.G();
      if (g) g.paused = true;
    });

    const meta = await page.evaluate((modes) => {
      const out = {
        hasBotBase: !!window.SKBotBase,
        hasMap: !!(window.SKMapData && Array.isArray(window.SKMapData.rooms) && window.SKMapData.rooms.length > 0),
        modes: {}
      };
      for (const m of modes) {
        const cfg = window.SKSanity && window.SKSanity.MODES_EXT && window.SKSanity.MODES_EXT[m];
        const prof = window.SKSanity && window.SKSanity.AI_PROFILES && window.SKSanity.AI_PROFILES[m];
        const impl = window.SKModes && window.SKModes.get(m);
        out.modes[m] = {
          hasCfg: !!cfg,
          hasProfile: !!prof,
          profileSym: (m !== 'control') || !!(
            prof && prof.human && prof.alien &&
            prof.human.anchorCount === prof.alien.anchorCount &&
            prof.human.pushCount === prof.alien.pushCount &&
            prof.human.rotateCount === prof.alien.rotateCount &&
            prof.human.rotateLeadSec === prof.alien.rotateLeadSec &&
            prof.human.pushMinDist === prof.alien.pushMinDist &&
            prof.human.pushMaxDist === prof.alien.pushMaxDist &&
            prof.human.awareRangeLit === prof.alien.awareRangeLit &&
            prof.human.soloEnemyRadius === prof.alien.soloEnemyRadius &&
            prof.human.huntOutnumberMin === prof.alien.huntOutnumberMin
          ),
          hasImpl: !!impl,
          hasInit: !!(impl && typeof impl.init === 'function'),
          hasTick: !!(impl && typeof impl.tick === 'function'),
          hasAiTick: !!(impl && typeof impl.aiTick === 'function'),
          vipHp: cfg && cfg.vipHp,
          teamSize: cfg && cfg.teamSize
        };
      }
      return out;
    }, TARGET_MODES);

    check(meta.hasBotBase, 'SKBotBase 已挂载');
    check(meta.hasMap, 'SKMapData.rooms 已加载');
    for (const m of TARGET_MODES) {
      const mm = meta.modes[m];
      check(mm && mm.hasCfg, m + ' SKSanity.MODES_EXT 配置存在');
      check(mm && mm.hasProfile, m + ' SKSanity.AI_PROFILES 策略存在');
      if (m === 'control') check(mm && mm.profileSym, 'control 蓝红战术权重完全对称');
      if (m === 'control') {
        const pipeAudit = await page.evaluate(() => {
          const cfg = window.SKSanity.MODES_EXT.control;
          const pipes = (window.SKMapData && window.SKMapData.pipes) || [];
          const bads = [];
          const seps = [];
          let minSep = 180;
          for (const [hid, sp] of Object.entries(cfg.spawns || {})) {
            let bd = 1e9;
            for (const q of pipes) bd = Math.min(bd, Math.hypot(q.x - sp.bad.x, q.y - sp.bad.y));
            if (bd < 6.0) bads.push(hid + '=' + bd.toFixed(1));
            /* 软约束：不再限定优/劣活异舱或避开热点本舱，只看两者相对热点中心是否尽量分居不同侧 */
            const zn = cfg.zones && cfg.zones[hid];
            let cx = (sp.good.x + sp.bad.x) / 2, cy = (sp.good.y + sp.bad.y) / 2;
            if (zn && zn.poly && zn.poly.length >= 3) {
              let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
              for (const [x, y] of zn.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
              cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
            }
            const ag = Math.atan2(sp.good.y - cy, sp.good.x - cx);
            const ab = Math.atan2(sp.bad.y - cy, sp.bad.x - cx);
            let d = Math.abs(ag - ab);
            if (d > Math.PI) d = Math.PI * 2 - d;
            const deg = d * 180 / Math.PI;
            seps.push(hid + '=' + deg.toFixed(0) + '°');
            if (deg < minSep) minSep = deg;
          }
          return { ok: bads.length === 0, bads, seps, sideOk: minSep >= 45, minSep: +minSep.toFixed(1) };
        });
        check(pipeAudit.sideOk, 'control 优劣活不挤在热点同一侧（与热点中心夹角 ≥45°）',
          '最小夹角 ' + pipeAudit.minSep + '° · ' + pipeAudit.seps.join(' '));
        check(pipeAudit.ok, 'control 劣活区远离管道口 (≥6格)', pipeAudit.ok ? '全部达标' : pipeAudit.bads.join(','));
      }
      check(mm && mm.hasImpl && mm.hasInit && mm.hasTick && mm.hasAiTick, m + ' SKModes 生命周期完整');
    }

    const steps = Math.max(10, Math.round(SIM_SEC / DT));
    for (const m of TARGET_MODES) {
      for (let g = 0; g < GAMES; g++) {
        const seed = (BASE_SEED + g * 977 + (m === 'escort' ? 10000 : 0)) >>> 0;
        const res = await page.evaluate(({ mode, seed, dt, steps }) => {
          try {
            window.SKV3._t.setMode(mode);
            const simRes = window.SKV3._t.simGame({ seed, dt, maxNights: 1, maxSteps: steps });
            const G = window.SKV3._t.G ? window.SKV3._t.G() : null;
            if (!G) return { ok: false, err: '未能获取游戏状态 G' };
            if (G.extMode !== mode) return { ok: false, err: 'extMode 不匹配: ' + G.extMode };

            const st = G.modeState || {};
            let nanCount = 0;
            let benchRespawned = false;
            let aliveGuards = 0, aliveAmbush = 0, benchCount = 0;
            let vipHp = 0, vipHpMax = 0;

            for (let i = 0; i < G.agents.length; i++) {
              const a = G.agents[i];
              if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) nanCount++;
              if (a._extHp != null && !Number.isFinite(a._extHp)) nanCount++;
              if (a.bullet != null && !Number.isFinite(a.bullet)) nanCount++;
              if (mode === 'control') {
                if (a._ctrlBench) {
                  benchCount++;
                  if (a.alive) benchRespawned = true;
                } else if (a.alien) aliveAmbush++;
                else aliveGuards++;
              } else if (mode === 'escort') {
                if (a._isVip || i === st.vipIdx) {
                  vipHp = a._extHp | 0;
                  vipHpMax = a._extHpMax | 0;
                } else if (a.alien) aliveAmbush++;
                else aliveGuards++;
              }
            }

            const cfgNow = (window.SKSanity.MODES_EXT && window.SKSanity.MODES_EXT[mode]) || {};
            let ctrlRoles = null;
            if (mode === 'control') {
              const impl = window.SKModes.get('control');
              const stC = G.modeState;
              const hotC = stC && stC.points && stC.points[stC.hotIdx];
              const stubCtx = {
                G, M: window.SKMapData, cfg: cfgNow,
                roomById: id => window.SKMapData.rooms.find(r => r.id === id) || null,
                roomNameById: id => { const r = window.SKMapData.rooms.find(q => q.id === id); return r ? r.name : String(id || ''); },
                roomIdAt: window.SKV3._t.roomIdAt,
                free: () => true,
                nearestFree: (x, y) => [x, y],
                losNow: () => false,
                isHostile: (x, y) => !!(x && y && x.alien !== y.alien),
                findPath: (ax, ay, tx, ty) => [[tx, ty]],
                stepMove: () => {},
                moveSpeed: () => 4.2
              };
              const seen = { anchor: 0, push: 0, rotate: 0 };
              if (impl && hotC) {
                // 隔离验证三角色分工时清空飞来子弹，避免被 dodgeBullet 优先抢占
                G.bullets = [];
                // 验证控点前压 (push) 与锚点 (anchor)
                hotC.controller = 'human';
                hotC.contested = false;
                stC.hotT = 40;
                for (const a of G.agents) {
                  if (a && !a._ctrlBench && !a.alien) {
                    a.alive = true; a.downed = false; a.detained = false; a.stunT = 0;
                    a.bullet = 4; a._lootTarget = null; a._pipeGoal = null; a._pipeCD = 99;
                    a._ctrlRole = null;
                    impl.aiTick(stubCtx, a, 0.1);
                    if (a._ctrlRole && seen[a._ctrlRole] != null) seen[a._ctrlRole]++;
                  }
                }
                // 验证最后 ≤14s 提前转点 (rotate)
                stC.hotT = 10;
                for (const a of G.agents) {
                  if (a && !a._ctrlBench && !a.alien && a.alive) {
                    a._ctrlRole = null;
                    impl.aiTick(stubCtx, a, 0.1);
                    if (a._ctrlRole === 'rotate') seen.rotate++;
                  }
                }
              }
              ctrlRoles = seen;
            }
            return {
              ok: true,
              seed,
              steps: simRes && simRes.steps != null ? simRes.steps : steps,
              winner: simRes && simRes.winner ? simRes.winner : null,
              reason: simRes && simRes.reason ? simRes.reason : null,
              over: !!G.over,
              nanCount,
              aliveGuards,
              aliveAmbush,
              benchCount,
              benchRespawned,
              vipHp,
              vipHpMax,
              cfgVipHp: cfgNow.vipHp,
              vipProg: st.vipProg || 0,
              pointsNow: st.points ? st.points.length : 0,
              medbotLeftAfter: G.medbotLeft,
              ctrlRoles
            };
          } catch (e) {
            return { ok: false, err: e && e.stack ? e.stack.split('\n')[0] : String(e) };
          }
        }, { mode: m, seed, dt: DT, steps });

        const tag = m + '#' + (g + 1) + '(seed=' + seed + ')';
        check(res.ok, tag + ' 运行无异常', res.ok ? ('steps=' + res.steps + (res.winner ? (', winner=' + res.winner) : '')) : res.err);
        if (!res.ok) continue;

        check(res.nanCount === 0, tag + ' 无 NaN 坐标/血量/子弹', 'nan=' + res.nanCount);
        check(res.steps > 0, tag + ' 仿真步数正常推进', 'steps=' + res.steps);

        if (m === 'control') {
          check(res.aliveGuards === 7 && res.aliveAmbush === 7 && res.benchCount === 1,
            tag + ' 阵营 7v7 + 1 替补',
            'guard=' + res.aliveGuards + ' alien=' + res.aliveAmbush + ' bench=' + res.benchCount);
          check(!res.benchRespawned, tag + ' 替补槽位未复活');
          check(res.pointsNow > 0, tag + ' 存在争夺据点', 'points=' + res.pointsNow);
          check(res.ctrlRoles && res.ctrlRoles.anchor > 0 && res.ctrlRoles.push > 0 && res.ctrlRoles.rotate > 0,
            tag + ' 三角色战术分工触发 (anchor/push/rotate)',
            res.ctrlRoles ? ('anchor=' + res.ctrlRoles.anchor + ' push=' + res.ctrlRoles.push + ' rotate=' + res.ctrlRoles.rotate) : 'null');
        } else if (m === 'escort') {
          check(res.aliveGuards === 10 && res.aliveAmbush === 4 && res.vipHpMax > 0,
            tag + ' 阵营 10 护卫 + 4 伏击 + 1 博士',
            'guard=' + res.aliveGuards + ' ambush=' + res.aliveAmbush + ' vipHpMax=' + res.vipHpMax);
          check(res.vipHpMax === res.cfgVipHp, tag + ' 博士血量与配置一致', res.vipHpMax + '/' + res.cfgVipHp);
          check((res.medbotLeftAfter || 0) >= 900, tag + ' 医疗无人机无限电量', 'medbotLeft=' + res.medbotLeftAfter);
        }
      }
    }

    check(pageErrors.length === 0, '零 pageerror', pageErrors.length ? pageErrors[0] : '0');
    check(consoleErrors.length === 0, '零 console.error', consoleErrors.length ? consoleErrors[0] : '0');
  } finally {
    await browser.close();
  }
}

(async () => {
  console.log('[smoke:modes] 目标模式: ' + TARGET_MODES.join(', '));
  runStaticChecks();
  await runBrowserChecks();
  console.log('\n────────────────────────────────────────');
  console.log('[smoke:modes] 汇总：PASS ' + passCount + ' / FAIL ' + failCount);
  if (failures.length) {
    console.error('[smoke:modes] 失败项：\n  - ' + failures.join('\n  - '));
    process.exit(1);
  }
  console.log('[smoke:modes] 结果 PASS');
  process.exit(0);
})().catch(e => {
  console.error('[smoke:modes] 致命错误：' + (e && e.stack || e));
  process.exit(1);
});

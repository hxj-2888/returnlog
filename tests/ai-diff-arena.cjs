#!/usr/bin/env node
/* =============================================================
 * 新返航录 · 中 / 高 / 终极 AI 算法对抗竞技场（纯 Node vm + worker_threads）
 * -------------------------------------------------------------
 * 用法：
 *   node tests/ai-diff-arena.cjs [--modes control,demolition,escort]
 *        [--pairs medium:high,high:ultimate,medium:ultimate]
 *        [--seeds 20270201-20270210] [--workers 6] [--dt 0.1]
 *        [--no-pistol-mob 0|1] [--label tag]
 * ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const ROOT = path.resolve(__dirname, '..');
const BOOT_SEED = 0x5EED2027;

const SCRIPTS = [
  'js/config/version.js', 'js/engine/palette.js', 'js/data/map.js',
  'js/data/maps/map1.js', 'js/data/maps/map2.js', 'js/data/maps/registry.js',
  'js/engine/corridor-cover.js', 'js/data/plates.js', 'js/data/names.js',
  'js/data/lines.js', 'js/ui/templates.js', 'js/engine/clock.js',
  'js/engine/invariants.js', 'js/engine/geo.js', 'js/engine/assets.js',
  'js/engine/audio.js', 'js/engine/mode-utils.js', 'js/engine/status.js',
  'js/engine/zones.js', 'js/engine/pickups.js', 'js/engine/entities.js',
  'js/engine/respawn.js', 'js/engine/throwables.js', 'js/engine/slow-cc.js',
  'js/engine/bots.js', 'js/engine/sabotage.js', 'js/engine/ship-sys.js',
  'js/engine/meeting.js', 'js/sim/runner.js', 'js/engine/body.js',
  'js/ai/sanity.js', 'js/engine/loadout.js', 'js/data/weapon-art.js',
  'js/engine/weapon-economy.js', 'js/ai/ai-tactics.js', 'js/ai/traits.js',
  'js/ai/cognition.js', 'js/ai/base-sense.js', 'js/ai/base-move.js',
  'js/ai/body-ops.js', 'js/ai/human-brain.js', 'js/ai/alien-brain.js',
  'js/ai/night-ai.js', 'js/ai/bot-cover.js', 'js/ai/bot-base.js',
  'js/ai/bot-alert.js', 'js/t2/space.js', 'js/t2/ai.js', 'js/t2/trust.js',
  'js/t2/decision.js', 'js/t2/plate-task.js', 'js/t2/minigame.js',
  'js/engine/hull-bg.js', 'js/engine/pbr-light.js', 'js/view/hud.js',
  'js/view/backpack-overlay.js', 'js/view/player-cd-rings.js',
  'js/view/render-world-bg.js', 'js/view/render-fx.js', 'js/view/render.js',
  'js/ui/mobile.js', 'js/modes/registry.js', 'js/modes/brawl-bio.js',
  'js/modes/extract.js', 'js/modes/escape.js', 'js/modes/control.js',
  'js/modes/escort.js', 'js/modes/boss.js', 'js/modes/expedition.js',
  'js/modes/demolition.js', 'js/game.js', 'js/ui/tutorial.js', 'js/main.js',
  'js/ui/home.js', 'js/ui/armory-range.js', 'js/ui/armory.js', 'js/ui/replay.js',
  'js/data/lobby-story.js', 'js/ui/lobby-walk.js',
];

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] != null ? process.argv[i + 1] : def;
}

function parseSeeds(spec) {
  const out = [];
  for (const part of String(spec).split(',')) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) {
      const a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      for (let s = a; s <= b; s++) out.push(s >>> 0);
    } else if (part.trim()) out.push(parseInt(part, 10) >>> 0);
  }
  return out;
}

function makeCtxStub(cv) {
  const t = {
    canvas: cv,
    measureText: () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => ({ addColorStop() {}, addColorStops() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    createImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    isPointInPath: () => false, isPointInStroke: () => false, getLineDash: () => [],
  };
  return new Proxy(t, { get(tg, k) { return k in tg ? tg[k] : () => {}; }, set() { return true; } });
}

function makeStyle() {
  return { setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] != null ? String(this[k]) : ''; }, removeProperty(k) { delete this[k]; }, cssText: '', display: '' };
}

function makeCanvas() {
  const cv = {
    tagName: 'CANVAS', nodeName: 'CANVAS', width: 1280, height: 720, style: makeStyle(), dataset: {},
    getContext() { return makeCtxStub(cv); },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720, x: 0, y: 0 }; },
    toDataURL() { return ''; }, toBlob() {}, focus() {}, blur() {},
  };
  return cv;
}

function makeElement(tag, id) {
  return {
    tagName: String(tag || 'DIV').toUpperCase(), nodeName: String(tag || 'DIV').toUpperCase(),
    id: id || '', className: '', style: makeStyle(), dataset: {}, children: [],
    innerHTML: '', textContent: '', value: '', checked: false, disabled: false, hidden: false, tabIndex: 0,
    width: 1280, height: 720, clientWidth: 1280, clientHeight: 720, offsetWidth: 1280, offsetHeight: 720,
    scrollWidth: 1280, scrollHeight: 720, offsetLeft: 0, offsetTop: 0, scrollTop: 0, scrollLeft: 0,
    naturalWidth: 64, naturalHeight: 64, complete: true, readyState: 4,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    appendChild(c) { this.children.push(c); return c; }, append(...cs) { this.children.push(...cs); },
    prepend(...cs) { this.children.unshift(...cs); }, removeChild(c) { return c; }, insertBefore(c) { return c; },
    remove() {}, setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
    hasAttribute() { return false; }, toggleAttribute() { return false; }, matches() { return false; },
    getClientRects() { return []; }, scrollIntoView() {}, setPointerCapture() {}, releasePointerCapture() {},
    hasPointerCapture() { return false; }, cloneNode() { return makeElement(this.tagName, this.id); },
    normalize() {}, before() {}, after() {}, replaceWith() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720, x: 0, y: 0 }; },
    focus() {}, blur() {}, click() {}, contains() { return false; }, closest() { return null; },
    getContext() { return makeCtxStub(this); }, requestFullscreen() { return Promise.resolve(); },
    parentElement: null, parentNode: null,
  };
}

function buildSandbox() {
  const s = {};
  const storage = () => {
    const m = new Map();
    return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(String(k), String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), key: i => Array.from(m.keys())[i] || null, get length() { return m.size; } };
  };
  const cache = {};
  const doc = {
    title: '新返航录', hidden: false, visibilityState: 'visible', readyState: 'complete',
    fullscreenElement: null, activeElement: null,
    body: makeElement('body'), documentElement: makeElement('html'), head: makeElement('head'),
    getElementById(id) { if (!cache[id]) cache[id] = (id === 'cv') ? makeCanvas() : makeElement('div', id); return cache[id]; },
    createElement(tag) { return String(tag || 'div').toLowerCase() === 'canvas' ? makeCanvas() : makeElement(tag); },
    createTextNode(t) { return { textContent: t, nodeType: 3 }; },
    createDocumentFragment() { return makeElement('fragment'); },
    querySelector() { return null; }, querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    fonts: { ready: Promise.resolve(), check() { return true; }, add() {} },
    exitFullscreen() { return Promise.resolve(); }, createEvent() { return { initEvent() {} }; }, hasFocus() { return true; },
  };
  doc.body.parentElement = doc.documentElement;
  s.window = s; s.self = s; s.parent = s; s.top = s; s.frames = s; s.document = doc;
  s.location = { href: 'file:///' + ROOT.replace(/\\/g, '/') + '/index.html?test', search: '?test', hash: '', protocol: 'file:', host: '', hostname: '', port: '', pathname: '/index.html', origin: 'null', reload() {}, replace() {}, assign() {}, toString() { return this.href; } };
  s.history = { pushState() {}, replaceState() {}, back() {}, forward() {}, state: null, length: 1 };
  s.navigator = { userAgent: 'Mozilla/5.0 (NodeVM)', language: 'zh-CN', languages: ['zh-CN'], platform: 'Win32', hardwareConcurrency: 4, maxTouchPoints: 0, onLine: true, cookieEnabled: false, doNotTrack: null, vendor: '' };
  s.localStorage = storage(); s.sessionStorage = storage();
  s.performance = { now: () => Date.now(), timeOrigin: Date.now(), mark() {}, measure() {} };
  s.devicePixelRatio = 1; s.innerWidth = 1280; s.innerHeight = 720; s.outerWidth = 1280; s.outerHeight = 720;
  s.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelDepth: 24 };
  s.scrollX = 0; s.scrollY = 0; s.pageXOffset = 0; s.pageYOffset = 0;
  s.scrollTo = () => {}; s.scroll = () => {}; s.scrollBy = () => {};
  s.focus = () => {}; s.blur = () => {}; s.close = () => {}; s.open = () => null; s.print = () => {};
  s.alert = () => {}; s.confirm = () => false; s.prompt = () => null;
  s.addEventListener = () => {}; s.removeEventListener = () => {}; s.dispatchEvent = () => true;
  s.postMessage = () => {}; s.append = () => {}; s.prepend = () => {};
  s.requestAnimationFrame = () => 1; s.cancelAnimationFrame = () => {};
  s.requestIdleCallback = cb => { try { cb({ didTimeout: false, timeRemaining: () => 5 }); } catch (e) {} return 1; };
  s.cancelIdleCallback = () => {};
  s.getComputedStyle = () => ({ getPropertyValue: () => '', width: '10px', height: '10px', fontSize: '16px', lineHeight: '20px', display: 'block' });
  s.matchMedia = q => ({ matches: false, media: String(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return true; } });
  s.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  s.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  s.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
  s.Event = class { constructor(type, opts) { this.type = type; Object.assign(this, opts || {}); } preventDefault() {} stopPropagation() {} };
  s.CustomEvent = s.Event;
  s.Image = class { constructor() { this.width = 64; this.height = 64; this.naturalWidth = 64; this.naturalHeight = 64; this.complete = true; this._ls = []; this._src = ''; } addEventListener(t, f) { this._ls.push([t, f]); } removeEventListener() {} dispatchEvent() { return true; } set src(v) { this._src = v; const ls = this._ls.splice(0); for (const [t, f] of ls) if (t === 'load') { try { f.call(this, { type: 'load' }); } catch (e) {} } } get src() { return this._src; } };
  s.Audio = class { constructor() { this.readyState = 4; this.paused = true; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } load() {} canPlayType() { return 'probably'; } addEventListener() {} removeEventListener() {} dispatchEvent() { return true; } getAttribute() { return null; } setAttribute() {} };
  s.fetch = () => Promise.reject(new Error('sim-no-fetch'));
  s.XMLHttpRequest = class { open() {} send() {} addEventListener() {} setRequestHeader() {} };
  s.WebSocket = class { constructor() { this.readyState = 1; } send() {} close() {} addEventListener() {} };
  class VMURL extends global.URL {}
  VMURL.createObjectURL = () => ''; VMURL.revokeObjectURL = () => {};
  s.URL = VMURL; s.Blob = global.Blob; s.TextEncoder = global.TextEncoder; s.TextDecoder = global.TextDecoder;
  s.queueMicrotask = global.queueMicrotask; s.structuredClone = global.structuredClone;
  s.crypto = { getRandomValues: a => require('crypto').webcrypto.getRandomValues(a), randomUUID: () => require('crypto').randomUUID() };
  s.setTimeout = (fn, ms, ...r) => { const t = setTimeout(fn, ms, ...r); if (t.unref) t.unref(); return t; };
  s.setInterval = (fn, ms, ...r) => { const t = setInterval(fn, ms, ...r); if (t.unref) t.unref(); return t; };
  s.clearTimeout = clearTimeout; s.clearInterval = clearInterval;
  return s;
}

const SCRIPT_CACHE = SCRIPTS.map(rel => ({ rel, code: fs.readFileSync(path.join(ROOT, rel), 'utf8') }));

function loadScripts(ctx) {
  vm.runInContext(
    'var __simFakeT=1735732800000,__simFakeStep=16.6667;Date.now=function(){__simFakeT+=__simFakeStep;return __simFakeT;};if(typeof performance==="object"&&performance){performance.now=function(){__simFakeT+=__simFakeStep;return __simFakeT;};}',
    ctx, { filename: 'sim-fake-clocks' }
  );
  for (const item of SCRIPT_CACHE) vm.runInContext(item.code, ctx, { filename: item.rel });
}

function runOneMatch(job) {
  const { mode, seed, diffH, diffA, dt, maxSteps, noPistolMob, disablePistolSide } = job;
  const sandbox = buildSandbox();
  vm.createContext(sandbox);
  loadScripts(sandbox);
  try {
    const bootSeed = (seed ^ 0x9E3779B9) >>> 0;
    vm.runInContext('if(typeof SKSim==="object"&&SKSim&&typeof SKSim.simRng==="function"){Math.random=SKSim.simRng(' + bootSeed + ');}', sandbox);
  } catch (e) {}

  sandbox._SK_TEAM_DIFF_OVERRIDE = { human: diffH, alien: diffA };
  sandbox._SK_DISABLE_PISTOL_MOBILITY = !!noPistolMob;
  sandbox._SK_DISABLE_PISTOL_MOBILITY_SIDE = disablePistolSide || null;
  sandbox.SKV3.start('spect', null, mode);
  if (typeof sandbox.SKV3.setSfxVolume === 'function') { try { sandbox.SKV3.setSfxVolume(0); } catch (e) {} }
  const G0 = sandbox.SKV3._t.G();
  if (G0) {
    G0.paused = true;
    G0._teamDiffOverride = { human: diffH, alien: diffA };
    if (noPistolMob) G0._disablePistolMobility = true;
    if (disablePistolSide) G0._disablePistolMobilitySide = disablePistolSide;
  }
  if (sandbox.SKV3._t.setMode) sandbox.SKV3._t.setMode(mode);

  const stat = { human: { calls: 0, pistolCalls: 0, spdSum: 0 }, alien: { calls: 0, pistolCalls: 0, spdSum: 0 } };
  const E = sandbox.SKWeaponEcon;
  if (E && typeof E.applyMoveModifiers === 'function') {
    const orig = E.applyMoveModifiers;
    E.applyMoveModifiers = function (G, a, sp) {
      const out = orig.apply(this, arguments);
      if (a && a.alive && !a.downed) {
        const s = a.alien ? stat.alien : stat.human;
        s.calls++;
        if (a._weaponSlot === 2) s.pistolCalls++;
        s.spdSum += out;
      }
      return out;
    };
  }

  const r = sandbox.SKV3._t.simGame({ seed: seed >>> 0, dt, maxNights: 1, maxSteps, debug: false });
  const G2 = sandbox.SKV3._t.G();
  const st2 = G2 && G2.modeState;
  let scoreH = 0, scoreA = 0;
  if (mode === 'control' && st2 && st2.score) {
    scoreH = +(st2.score.human || 0);
    scoreA = +(st2.score.alien || 0);
  } else if (mode === 'demolition' && st2) {
    scoreH = st2.blueScore | 0;
    scoreA = st2.redScore | 0;
  } else if (mode === 'escort' && st2) {
    scoreH = r.winner === 'human' ? 1 : 0;
    scoreA = r.winner === 'alien' ? 1 : 0;
  } else if (mode === 'bio' || mode === 'brawl') {
    scoreH = Math.round(G2 && G2.brawlT ? G2.brawlT : 0);
    scoreA = r.winner === 'alien' ? 1 : 0;
  }
  return {
    mode, seed, diffH, diffA,
    hi: job.hi, lo: job.lo, hiSide: job.hiSide,
    winner: r.winner || 'draw',
    why: r.why || '',
    steps: r.steps | 0,
    scoreH, scoreA,
    pistolPctH: stat.human.calls ? +(stat.human.pistolCalls / stat.human.calls * 100).toFixed(1) : 0,
    pistolPctA: stat.alien.calls ? +(stat.alien.pistolCalls / stat.alien.calls * 100).toFixed(1) : 0,
    avgSpdH: stat.human.calls ? +(stat.human.spdSum / stat.human.calls).toFixed(2) : 0,
    avgSpdA: stat.alien.calls ? +(stat.alien.spdSum / stat.alien.calls).toFixed(2) : 0,
  };
}

if (!isMainThread) {
  const results = [];
  for (const job of workerData.jobs) results.push(runOneMatch(job));
  parentPort.postMessage(results);
} else {
  const modes = arg('modes', 'control,demolition,escort').split(',').map(s => s.trim()).filter(Boolean);
  const pairs = arg('pairs', 'medium:high,high:ultimate,medium:ultimate').split(',').map(s => s.trim().split(':')).filter(p => p.length === 2);
  const seeds = parseSeeds(arg('seeds', '20270201-20270206'));
  const workersN = Math.max(1, parseInt(arg('workers', '6'), 10) || 6);
  const dt = parseFloat(arg('dt', '0.1')) || 0.1;
  const maxSteps = parseInt(arg('max-steps', '7000'), 10) || 7000;
  const noPistolMob = arg('no-pistol-mob', '0') === '1';
  const abPistol = arg('ab-pistol', '0') === '1';
  const label = arg('label', abPistol ? 'ab-pistol' : (noPistolMob ? 'baseline' : 'pistol-mob'));

  const jobs = [];
  for (const mode of modes) {
    for (const [lo, hi] of pairs) {
      for (const seed of seeds) {
        if (abPistol) {
          jobs.push({ mode, seed, diffH: hi, diffA: hi, dt, maxSteps, noPistolMob: false, disablePistolSide: 'alien', hi: hi + '(pistolON)', lo: hi + '(pistolOFF)', hiSide: 'human' });
          jobs.push({ mode, seed, diffH: hi, diffA: hi, dt, maxSteps, noPistolMob: false, disablePistolSide: 'human', hi: hi + '(pistolON)', lo: hi + '(pistolOFF)', hiSide: 'alien' });
        } else {
          jobs.push({ mode, seed, diffH: hi, diffA: lo, dt, maxSteps, noPistolMob, hi, lo, hiSide: 'human' });
          jobs.push({ mode, seed, diffH: lo, diffA: hi, dt, maxSteps, noPistolMob, hi, lo, hiSide: 'alien' });
        }
      }
    }
  }

  const t0 = Date.now();
  console.log(`[arena:${label}] modes=${modes.join(',')} pairs=${pairs.map(p => p.join(' vs ')).join(' | ')} seeds=${seeds.length}x2(swap) total=${jobs.length} jobs, workers=${workersN}, pistolMob=${!noPistolMob}`);

  const buckets = Array.from({ length: Math.min(workersN, jobs.length) }, () => []);
  jobs.forEach((j, idx) => buckets[idx % buckets.length].push(j));

  Promise.all(buckets.map(b => new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { jobs: b } });
    w.on('message', resolve);
    w.on('error', reject);
  }))).then(parts => {
    const all = parts.flat();
    const groups = new Map();
    for (const r of all) {
      const hi = r.hi;
      const lo = r.lo;
      const hiIsH = (r.hiSide === 'human');
      const key = `${r.mode}|${lo}:${hi}`;
      if (!groups.has(key)) groups.set(key, { mode: r.mode, lo, hi, n: 0, hiW: 0, loW: 0, draw: 0, hiScoreDiff: 0, hiPistolPct: 0, loPistolPct: 0, hiSpd: 0, loSpd: 0 });
      const g = groups.get(key);
      g.n++;
      const hiWon = (hiIsH && r.winner === 'human') || (!hiIsH && r.winner === 'alien');
      const loWon = (hiIsH && r.winner === 'alien') || (!hiIsH && r.winner === 'human');
      if (hiWon) g.hiW++;
      else if (loWon) g.loW++;
      else g.draw++;
      g.hiScoreDiff += hiIsH ? (r.scoreH - r.scoreA) : (r.scoreA - r.scoreH);
      g.hiPistolPct += hiIsH ? r.pistolPctH : r.pistolPctA;
      g.loPistolPct += hiIsH ? r.pistolPctA : r.pistolPctH;
      g.hiSpd += hiIsH ? r.avgSpdH : r.avgSpdA;
      g.loSpd += hiIsH ? r.avgSpdA : r.avgSpdH;
    }

    console.log('\n==================== 算法对抗汇总 (' + label + ') ====================');
    console.log('Mode        | Pair               | N  | HiWin% (W/D/L)   | AvgDiff | HiPistol% / LoPistol% | HiSpd / LoSpd');
    console.log('------------+--------------------+----+------------------+---------+-----------------------+--------------');
    const byPair = new Map();
    for (const g of groups.values()) {
      const wr = ((g.hiW + g.draw * 0.5) / g.n * 100).toFixed(1).padStart(5);
      const wdl = `${g.hiW}/${g.draw}/${g.loW}`.padEnd(8);
      const diff = (g.hiScoreDiff / g.n).toFixed(1).padStart(7);
      const hp = (g.hiPistolPct / g.n).toFixed(1).padStart(5);
      const lp = (g.loPistolPct / g.n).toFixed(1).padStart(5);
      const hs = (g.hiSpd / g.n).toFixed(2);
      const ls = (g.loSpd / g.n).toFixed(2);
      console.log(`${g.mode.padEnd(11)} | ${(g.hi + ' vs ' + g.lo).padEnd(18)} | ${String(g.n).padStart(2)} | ${wr}% (${wdl}) | ${diff} | ${hp}% / ${lp}%       | ${hs} / ${ls}`);
      const pk = `${g.lo}:${g.hi}`;
      if (!byPair.has(pk)) byPair.set(pk, { lo: g.lo, hi: g.hi, n: 0, hiW: 0, loW: 0, draw: 0, hiPistolPct: 0, loPistolPct: 0, hiSpd: 0, loSpd: 0 });
      const bp = byPair.get(pk);
      bp.n += g.n; bp.hiW += g.hiW; bp.loW += g.loW; bp.draw += g.draw;
      bp.hiPistolPct += g.hiPistolPct; bp.loPistolPct += g.loPistolPct;
      bp.hiSpd += g.hiSpd; bp.loSpd += g.loSpd;
    }
    console.log('------------+--------------------+----+------------------+---------+-----------------------+--------------');
    for (const bp of byPair.values()) {
      const wr = ((bp.hiW + bp.draw * 0.5) / bp.n * 100).toFixed(1).padStart(5);
      const wdl = `${bp.hiW}/${bp.draw}/${bp.loW}`.padEnd(8);
      const hp = (bp.hiPistolPct / bp.n).toFixed(1).padStart(5);
      const lp = (bp.loPistolPct / bp.n).toFixed(1).padStart(5);
      const hs = (bp.hiSpd / bp.n).toFixed(2);
      const ls = (bp.loSpd / bp.n).toFixed(2);
      console.log(`${'ALL'.padEnd(11)} | ${(bp.hi + ' vs ' + bp.lo).padEnd(18)} | ${String(bp.n).padStart(2)} | ${wr}% (${wdl}) |     -   | ${hp}% / ${lp}%       | ${hs} / ${ls}`);
    }
    console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }).catch(err => {
    console.error(err);
    process.exit(1);
  });
}

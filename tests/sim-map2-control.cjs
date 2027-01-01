#!/usr/bin/env node
/* =============================================================
 * 新返航录 · Map 2 热点争夺无头模拟（纯 Node vm + worker_threads，无 Playwright）
 * -------------------------------------------------------------
 * 用法：
 *   node tests/sim-map2-control.cjs [--seeds 20270101-20270105] [--dt 0.1]
 *        [--max-steps 7000] [--workers 5] [--label tag] [--out tests/reports/x.json]
 *        [--verbose]
 * 方法：
 *   - 主线程按 seed 拆 worker 线程，每 worker 独立 vm 上下文按 index.html 同序
 *     加载全部 79 个脚本（零构建、file:// 同源口径）；
 *   - SKV3.start('spect', null, 'control') 进入 Map 2 热点争夺（?test 门禁探针口径，
 *     与 tests/mc-ext.cjs 的 control 批次同参：dt=0.1 / maxNights=1 / maxSteps=7000）；
 *   - SKWeaponEcon.buyAmmo/buySupplies/buyArmor 运行时包装打点（不改真源），
 *     统计商店三件套购买次数分布；
 *   - SKV3._t.simGame({seed, dt, maxNights:1, maxSteps}) 跑真实 update/AI/热点逻辑；
 *   - 采集 tel.hot.time（human/alien/contested/empty）、roomTime、比分、respawn 遥测。
 * 输出：
 *   tests/reports/sim-map2-control-<label>.json + 控制台汇总表
 * ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const ROOT = path.resolve(__dirname, '..');
/* boot 期固定种子：模块顶层与 SKV3.start 阶段的随机全部可复现（局内流由 simGame 局种子接管） */
const BOOT_SEED = 0x5EED2027;

/* index.html 的 <script> 加载顺序（唯一加载清单，与页面同序；?v= 参数剥离） */
const SCRIPTS = [
  'js/config/version.js',
  'js/engine/palette.js',
  'js/data/map.js',
  'js/data/maps/map1.js',
  'js/data/maps/map2.js',
  'js/data/maps/registry.js',
  'js/engine/corridor-cover.js',
  'js/data/plates.js',
  'js/data/names.js',
  'js/data/lines.js',
  'js/ui/templates.js',
  'js/engine/clock.js',
  'js/engine/invariants.js',
  'js/engine/geo.js',
  'js/engine/assets.js',
  'js/engine/audio.js',
  'js/engine/mode-utils.js',
  'js/engine/status.js',
  'js/engine/zones.js',
  'js/engine/pickups.js',
  'js/engine/entities.js',
  'js/engine/respawn.js',
  'js/engine/throwables.js',
  'js/engine/tactical-gadgets.js',
  'js/engine/bots.js',
  'js/engine/sabotage.js',
  'js/engine/ship-sys.js',
  'js/engine/meeting.js',
  'js/sim/runner.js',
  'js/engine/body.js',
  'js/ai/sanity.js',
  'js/engine/loadout.js',
  'js/data/weapon-art.js',
  'js/engine/weapon-economy.js',
  'js/ai/ai-tactics.js',
  'js/ai/traits.js',
  'js/ai/cognition.js',
  'js/ai/base-sense.js',
  'js/ai/base-move.js',
  'js/ai/body-ops.js',
  'js/ai/human-brain.js',
  'js/ai/alien-brain.js',
  'js/ai/night-ai.js',
  'js/ai/bot-cover.js',
  'js/ai/bot-base.js',
  'js/ai/bot-alert.js',
  'js/t2/space.js',
  'js/t2/ai.js',
  'js/t2/trust.js',
  'js/t2/decision.js',
  'js/t2/plate-task.js',
  'js/t2/minigame.js',
  'js/engine/hull-bg.js',
  'js/engine/pbr-light.js',
  'js/view/hud.js',
  'js/view/backpack-overlay.js',
  'js/view/player-cd-rings.js',
  'js/view/render-world-bg.js',
  'js/view/render-fx.js',
  'js/view/render.js',
  'js/ui/mobile.js',
  'js/modes/registry.js',
  'js/modes/brawl-bio.js',
  'js/modes/extract.js',
  'js/modes/escape.js',
  'js/modes/control.js',
  'js/modes/escort.js',
  'js/modes/boss.js',
  'js/modes/expedition.js',
  'js/modes/demolition.js',
  'js/game.js',
  'js/ui/tutorial.js',
  'js/main.js',
  'js/ui/home.js',
  'js/ui/armory-range.js',
  'js/ui/armory.js',
  'js/ui/replay.js',
  'js/data/lobby-story.js',
  'js/ui/lobby-walk.js',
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
    } else if (part.trim()) {
      out.push((parseInt(part, 10) >>> 0));
    }
  }
  return out;
}

/* ---------------- DOM / 浏览器桩（vm 沙盒专用，不进真源） ---------------- */

function makeCtxStub(cv) {
  const t = {
    canvas: cv,
    measureText: () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10, width: 10 }),
    createLinearGradient: () => ({ addColorStop() {}, addColorStops() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    putImageData() {},
    createImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    isPointInPath: () => false,
    isPointInStroke: () => false,
    drawImage() {},
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    stroke() {}, fill() {}, rect() {}, arc() {}, ellipse() {}, arcTo() {}, bezierCurveTo() {},
    quadraticCurveTo() {}, clip() {}, translate() {}, rotate() {}, scale() {}, transform() {},
    setTransform() {}, resetTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    fillText() {}, strokeText() {}, setLineDash() {}, getLineDash: () => [],
  };
  return new Proxy(t, {
    get(target, k) {
      if (k in target) return target[k];
      return function () {};
    },
    set() { return true; },
  });
}

function makeStyle() {
  return {
    setProperty(k, v) { this[k] = v; },
    getPropertyValue(k) { return this[k] != null ? String(this[k]) : ''; },
    removeProperty(k) { delete this[k]; },
    cssText: '',
    display: '', position: '', opacity: '', transform: '',
  };
}

function makeCanvas() {
  const cv = {
    tagName: 'CANVAS', nodeName: 'CANVAS', width: 1280, height: 720,
    style: makeStyle(), dataset: {},
    getContext() { return makeCtxStub(cv); },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720, x: 0, y: 0 }; },
    toDataURL() { return ''; }, toBlob() {},
    focus() {}, blur() {},
  };
  return cv;
}

function makeElement(tag, id) {
  return {
    tagName: String(tag || 'DIV').toUpperCase(),
    nodeName: String(tag || 'DIV').toUpperCase(),
    id: id || '',
    className: '',
    style: makeStyle(),
    dataset: {},
    children: [],
    innerHTML: '', textContent: '', value: '',
    checked: false, disabled: false, hidden: false, tabIndex: 0,
    width: 1280, height: 720,
    clientWidth: 1280, clientHeight: 720,
    offsetWidth: 1280, offsetHeight: 720,
    scrollWidth: 1280, scrollHeight: 720,
    offsetLeft: 0, offsetTop: 0, scrollTop: 0, scrollLeft: 0,
    naturalWidth: 64, naturalHeight: 64, complete: true, readyState: 4,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    appendChild(c) { this.children.push(c); return c; },
    append(...cs) { for (const c of cs) this.children.push(c); },
    prepend(...cs) { this.children.unshift(...cs); },
    removeChild(c) { return c; },
    insertBefore(c) { return c; },
    remove() {},
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
    hasAttribute() { return false; }, toggleAttribute() { return false; },
    matches() { return false; },
    getClientRects() { return []; },
    scrollIntoView() {},
    setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture() { return false; },
    cloneNode() { return makeElement(this.tagName, this.id); },
    normalize() {},
    before() {}, after() {}, replaceWith() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720, x: 0, y: 0 }; },
    focus() {}, blur() {}, click() {},
    contains() { return false; }, closest() { return null; },
    getContext() { return makeCtxStub(this); },
    requestFullscreen() { return Promise.resolve(); },
    parentElement: null,
    parentNode: null,
  };
}

function buildImageStub() {
  class StubImage {
    constructor() {
      this.width = 64; this.height = 64;
      this.naturalWidth = 64; this.naturalHeight = 64;
      this.complete = true; this.crossOrigin = null;
      this._ls = []; this._src = '';
    }
    addEventListener(t, f) { this._ls.push([t, f]); }
    removeEventListener() {}
    dispatchEvent() { return true; }
    set src(v) {
      this._src = v;
      const ls = this._ls.splice(0);
      for (const [t, f] of ls) {
        if (t === 'load') { try { f.call(this, { type: 'load' }); } catch (e) {} }
      }
    }
    get src() { return this._src; }
  }
  return StubImage;
}

function buildAudioStub() {
  class StubAudio {
    constructor() {
      this.readyState = 4; this.networkState = 2; this.volume = 1; this.muted = false;
      this.loop = false; this.playbackRate = 1; this.currentTime = 0; this.duration = 1;
      this.preload = 'auto'; this._src = ''; this.paused = true;
    }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    load() {}
    canPlayType() { return 'probably'; }
    addEventListener() {} removeEventListener() {} dispatchEvent() { return true; }
    getAttribute() { return null; } setAttribute() {}
    set src(v) { this._src = v; }
    get src() { return this._src; }
  }
  return StubAudio;
}

function buildDocumentStub() {
  const cache = {};
  const doc = {
    title: '新返航录', hidden: false, visibilityState: 'visible', readyState: 'complete',
    fullscreenElement: null, activeElement: null,
    body: makeElement('body'), documentElement: makeElement('html'), head: makeElement('head'),
    getElementById(id) {
      if (!cache[id]) cache[id] = (id === 'cv') ? makeCanvas() : makeElement('div', id);
      return cache[id];
    },
    createElement(tag) {
      const t = String(tag || 'div').toLowerCase();
      return (t === 'canvas') ? makeCanvas() : makeElement(t);
    },
    createTextNode(t) { return { textContent: t, nodeType: 3 }; },
    createDocumentFragment() { return makeElement('fragment'); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    fonts: { ready: Promise.resolve(), check() { return true; }, add() {} },
    exitFullscreen() { return Promise.resolve(); },
    createEvent() { return { initEvent() {} }; },
    hasFocus() { return true; },
  };
  doc.body.parentElement = doc.documentElement;
  return doc;
}

function buildSandbox() {
  const sandbox = {};
  const storage = () => {
    const m = new Map();
    return {
      getItem: k => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(String(k), String(v)),
      removeItem: k => m.delete(k),
      clear: () => m.clear(),
      key: i => Array.from(m.keys())[i] || null,
      get length() { return m.size; },
    };
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.parent = sandbox;
  sandbox.top = sandbox;
  sandbox.frames = sandbox;
  sandbox.document = buildDocumentStub();
  sandbox.location = {
    href: 'file:///' + ROOT.replace(/\\/g, '/') + '/index.html?test',
    search: '?test', hash: '', protocol: 'file:', host: '', hostname: '', port: '',
    pathname: '/index.html', origin: 'null',
    reload() {}, replace() {}, assign() {}, toString() { return this.href; },
  };
  sandbox.history = { pushState() {}, replaceState() {}, back() {}, forward() {}, state: null, length: 1 };
  sandbox.navigator = {
    userAgent: 'Mozilla/5.0 (NodeVM) WorkBuddySim', language: 'zh-CN', languages: ['zh-CN'],
    platform: 'Win32', hardwareConcurrency: 4, maxTouchPoints: 0, onLine: true,
    cookieEnabled: false, doNotTrack: null, vendor: '',
  };
  sandbox.localStorage = storage();
  sandbox.sessionStorage = storage();
  sandbox.performance = { now: () => Date.now(), timeOrigin: Date.now(), mark() {}, measure() {} };
  sandbox.devicePixelRatio = 1;
  sandbox.innerWidth = 1280; sandbox.innerHeight = 720;
  sandbox.outerWidth = 1280; sandbox.outerHeight = 720;
  sandbox.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelDepth: 24 };
  sandbox.scrollX = 0; sandbox.scrollY = 0; sandbox.pageXOffset = 0; sandbox.pageYOffset = 0;
  sandbox.scrollTo = () => {}; sandbox.scroll = () => {}; sandbox.scrollBy = () => {};
  sandbox.focus = () => {}; sandbox.blur = () => {}; sandbox.close = () => {}; sandbox.open = () => null;
  sandbox.print = () => {};
  sandbox.alert = () => {}; sandbox.confirm = () => false; sandbox.prompt = () => null;
  sandbox.addEventListener = () => {};
  sandbox.removeEventListener = () => {};
  sandbox.dispatchEvent = () => true;
  sandbox.postMessage = () => {};
  sandbox.append = () => {}; sandbox.prepend = () => {};
  sandbox.requestAnimationFrame = () => 1;   /* 关键：不驱动画帧循环，模拟走 simGame 同步步进 */
  sandbox.cancelAnimationFrame = () => {};
  sandbox.requestIdleCallback = cb => { try { cb({ didTimeout: false, timeRemaining: () => 5 }); } catch (e) {} return 1; };
  sandbox.cancelIdleCallback = () => {};
  sandbox.getComputedStyle = () => ({
    getPropertyValue: () => '',
    width: '10px', height: '10px', fontSize: '16px', lineHeight: '20px', display: 'block',
  });
  sandbox.matchMedia = q => ({
    matches: false, media: String(q),
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    dispatchEvent() { return true; },
  });
  sandbox.ResizeObserver = class { constructor() {} observe() {} unobserve() {} disconnect() {} };
  sandbox.IntersectionObserver = class { constructor() {} observe() {} unobserve() {} disconnect() {} };
  sandbox.MutationObserver = class { constructor() {} observe() {} disconnect() {} takeRecords() { return []; } };
  sandbox.Event = class { constructor(type, opts) { this.type = type; Object.assign(this, opts || {}); } preventDefault() {} stopPropagation() {} };
  sandbox.CustomEvent = sandbox.Event;
  sandbox.Image = buildImageStub();
  sandbox.Audio = buildAudioStub();
  sandbox.fetch = () => Promise.reject(new Error('sim-no-fetch'));
  sandbox.XMLHttpRequest = class { open() {} send() {} addEventListener() {} setRequestHeader() {} };
  sandbox.WebSocket = class { constructor() { this.readyState = 1; } send() {} close() {} addEventListener() {} };
  class VMURL extends global.URL {}
  VMURL.createObjectURL = () => '';
  VMURL.revokeObjectURL = () => {};
  sandbox.URL = VMURL;
  sandbox.Blob = global.Blob;
  sandbox.TextEncoder = global.TextEncoder;
  sandbox.TextDecoder = global.TextDecoder;
  sandbox.queueMicrotask = global.queueMicrotask;
  sandbox.structuredClone = global.structuredClone;
  sandbox.crypto = { getRandomValues: a => require('crypto').webcrypto.getRandomValues(a), randomUUID: () => require('crypto').randomUUID() };
  /* 定时器：unref 防止资源加载兜底计时器吊住 worker 线程 */
  sandbox.setTimeout = (fn, ms, ...rest) => { const t = setTimeout(fn, ms, ...rest); if (t.unref) t.unref(); return t; };
  sandbox.setInterval = (fn, ms, ...rest) => { const t = setInterval(fn, ms, ...rest); if (t.unref) t.unref(); return t; };
  sandbox.clearTimeout = clearTimeout;
  sandbox.clearInterval = clearInterval;
  return sandbox;
}

function loadScripts(ctx, verbose) {
  /* 2027-01-01：确定性假时钟——corridor-cover.js 的 OBB 种子混入 Date.now()（wall-clock），
     bot-base/game.js 部分节流读 performance.now()，二者都会让同 seed 模拟漂移。
     统一替换为固定步进单调钟（每次调用 +16.67ms），调用序确定 → 数值确定 */
  vm.runInContext([
    'var __simFakeT = 1735732800000;',
    'var __simFakeStep = 16.6667;',
    'Date.now = function () { __simFakeT += __simFakeStep; return __simFakeT; };',
    'if (typeof performance === "object" && performance) { performance.now = function () { __simFakeT += __simFakeStep; return __simFakeT; }; }',
  ].join('\n'), ctx, { filename: 'sim-fake-clocks' });
  /* 2027-01-01：启动期固定种子——脚本加载与 SKV3.start 全程接管 Math.random（含模块顶层随机），
     局内逻辑由 simGame 用局种子重接管，finally 恢复到这个 boot 种子，同 seed 全程可复现 */
  vm.runInContext(
    'if (typeof SKSim === "object" && SKSim && typeof SKSim.simRng === "function") { Math.random = SKSim.simRng(' + BOOT_SEED + '); }',
    ctx,
    { filename: 'sim-boot-seed' }
  );
  for (const rel of SCRIPTS) {
    const file = path.join(ROOT, rel);
    const code = fs.readFileSync(file, 'utf8');
    try {
      vm.runInContext(code, ctx, { filename: rel });
    } catch (e) {
      throw new Error('脚本加载失败: ' + rel + ' → ' + e.message);
    }
  }
  if (verbose) console.log('[worker] ' + SCRIPTS.length + ' 个脚本加载完成');
}

/* ---------------- 单局模拟 ---------------- */

function runOneGame(seed, opts) {
  const verbose = !!opts.verbose;
  const dt = opts.dt || 0.1;
  const maxSteps = opts.maxSteps || 7000;
  const mode = opts.mode || 'control';

  const sandbox = buildSandbox();
  vm.createContext(sandbox);
  const ctx = sandbox;
  loadScripts(ctx, verbose);

  /* 2027-01-01：启动期固定种子——脚本加载后、SKV3.start 前接管 Math.random。
     boot 期（大厅/NPC/预加载等）的原生随机会持久进模块状态，造成同 seed 漂移；
     固定 boot 种子（局种子异或黄金分割常数）后，同 seed 全程可复现。
     simGame 内部会用局 seed 重接管 Math.random，finally 恢复到这个 boot 种子。 */
  try {
    const bootSeed = (seed ^ 0x9E3779B9) >>> 0;
    vm.runInContext(
      'if (typeof SKSim === "object" && SKSim && typeof SKSim.simRng === "function") { Math.random = SKSim.simRng(' + bootSeed + '); }',
      ctx,
      { filename: 'sim-boot-seed' }
    );
  } catch (e) { /* 保底：接管失败时维持原行为 */ }
  if (typeof sandbox.SKV3 !== 'object' || typeof sandbox.SKV3.start !== 'function') {
    throw new Error('SKV3 未定义（脚本加载链断裂）');
  }
  /* 与 mc-ext.cjs 同口径：旁观者局 + ?test 门禁探针（跳过开局会议小游戏） */
  sandbox.SKV3.start('spect', null, mode);
  if (typeof sandbox.SKV3.setSfxVolume === 'function') { try { sandbox.SKV3.setSfxVolume(0); } catch (e) {} }
  const G0 = sandbox.SKV3._t.G();
  if (G0) G0.paused = true;
  if (sandbox.SKV3._t.setMode) sandbox.SKV3._t.setMode(mode);

  /* 商店购买打点：包装 SKWeaponEcon.buy*（只统计 ok 的成功购买，不改真源） */
  const shop = { ammo: 0, supplies: 0, armor: 0 };
  const E = sandbox.SKWeaponEcon;
  if (E) {
    const wrap = {
      buyAmmo: 'ammo', buySupplies: 'supplies', buyArmor: 'armor',
    };
    for (const fn of Object.keys(wrap)) {
      if (typeof E[fn] !== 'function') continue;
      const orig = E[fn];
      E[fn] = function (G, a) {
        const r = orig.apply(this, arguments);
        try { if (r && r.ok) shop[wrap[fn]]++; } catch (e) {}
        return r;
      };
    }
  }

  const r = sandbox.SKV3._t.simGame({
    seed: seed >>> 0,
    dt: dt,
    maxNights: 1,
    maxSteps: maxSteps,
    debug: false,
  });

  /* 模式终局快照（demolition：回合/比分/经济/包点，供冒烟断言） */
  let demo = null;
  if (mode === 'demolition') {
    const G2 = sandbox.SKV3._t.G();
    const st2 = G2 && G2.modeState;
    if (st2) {
      const creditsBy = { blue: [], red: [] };
      const armorBy = { blue: [], red: [] };
      (G2.agents || []).forEach(ag => {
        if (!ag || ag._ctrlBench) return;
        const side = ag.alien ? 'red' : 'blue';
        creditsBy[side].push(ag._credits | 0);
        armorBy[side].push(ag._armorHp | 0);
      });
      const avg = arr => arr.length ? +(arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(1) : 0;
      demo = {
        round: st2.round | 0,
        blueScore: st2.blueScore | 0,
        redScore: st2.redScore | 0,
        phase: st2.phase || '',
        bombState: st2.bomb ? st2.bomb.state : null,
        roundWinner: st2.roundWinner || null,
        sites: (st2.sites || []).map(s => ({ key: s.key, room: s.room, hasPoly: !!s.poly, x: +s.x, y: +s.y })),
        avgCredits: { blue: avg(creditsBy.blue), red: avg(creditsBy.red) },
        avgArmorHp: { blue: avg(armorBy.blue), red: avg(armorBy.red) }
      };
    }
  }

  const ext = r.ext || {};
  const tel = ext.tel || {};
  const ht = (tel.hot && tel.hot.time) || { human: 0, alien: 0, contested: 0, empty: 0 };
  const hotTotal = (ht.human || 0) + (ht.alien || 0) + (ht.contested || 0) + (ht.empty || 0);
  const shopSum = shop.ammo + shop.supplies + shop.armor;

  return {
    seed: seed,
    winner: r.winner,
    why: r.why,
    steps: r.steps,
    durationSec: +(r.steps * dt).toFixed(1),
    humScore: +(ext.humScore || 0),
    aliScore: +(ext.aliScore || 0),
    completed150: !!(ext.humScore >= 150 || ext.aliScore >= 150),
    rotCount: ext.rotCount || 0,
    hotOrder: ext.hotOrder || [],
    hotTime: {
      human: +(ht.human || 0).toFixed(1),
      alien: +(ht.alien || 0).toFixed(1),
      contested: +(ht.contested || 0).toFixed(1),
      empty: +(ht.empty || 0).toFixed(1),
      total: +hotTotal.toFixed(1),
    },
    contestedPct: hotTotal ? +((ht.contested / hotTotal) * 100).toFixed(1) : 0,
    emptyPct: hotTotal ? +((ht.empty / hotTotal) * 100).toFixed(1) : 0,
    humanPct: hotTotal ? +((ht.human / hotTotal) * 100).toFixed(1) : 0,
    alienPct: hotTotal ? +((ht.alien / hotTotal) * 100).toFixed(1) : 0,
    roomTime: tel.hot ? tel.hot.roomTime : {},
    rotations: (tel.hot && tel.hot.rotations) || 0,
    respawn: tel.respawn ? {
      total: tel.respawn.total || 0,
      human: (tel.respawn.byTeam && tel.respawn.byTeam.human) || 0,
      alien: (tel.respawn.byTeam && tel.respawn.byTeam.alien) || 0,
      good: tel.respawn.good || 0,
      bad: tel.respawn.bad || 0,
      flips: tel.respawn.flips || 0,
    } : null,
    shop: {
      ammo: shop.ammo, supplies: shop.supplies, armor: shop.armor,
      total: shopSum,
      ammoPct: shopSum ? +((shop.ammo / shopSum) * 100).toFixed(1) : 0,
      suppliesPct: shopSum ? +((shop.supplies / shopSum) * 100).toFixed(1) : 0,
      armorPct: shopSum ? +((shop.armor / shopSum) * 100).toFixed(1) : 0,
    },
    kills: {
      human: (tel.bullet && tel.bullet.kills && tel.bullet.kills.human) || 0,
      alien: (tel.bullet && tel.bullet.kills && tel.bullet.kills.alien) || 0,
    },
    demo: demo,
  };
}

/* ---------------- 主线程 / worker 调度 ---------------- */

if (isMainThread) {
  /* --probe：单沙盒实测 agent 有效跑动速度（3s 准备 + 3s 跑动后的位移/时长） */
  if (process.argv.includes('--probe')) {
    const sandbox = buildSandbox();
    vm.createContext(sandbox);
    loadScripts(sandbox, false);
    sandbox.SKV3.start('spect', null, 'control');
    if (sandbox.SKV3._t.setMode) sandbox.SKV3._t.setMode('control');
    sandbox.SKV3._t.simGame({ seed: 20270101, dt: 0.1, maxNights: 1, maxSteps: 60 });
    const G = sandbox.SKV3._t.G();
    const st = G.modeState;
    const firstHot = st.points[0].id;
    const mapDef = sandbox.SKMaps.current();
    const os = mapDef.modeAnchors.control.openSpawns[firstHot];
    const RUN = (60 - 30) * 0.1; /* maxSteps*dt - openPrepSec */
    const rows = [];
    for (const a of G.agents) {
      if (!a || a._ctrlBench) continue;
      const side = (a.alien ? 'alien' : 'human');
      const oz = os[st.openSide && st.openSide[side] ? st.openSide[side] : (side === 'human' ? 'A' : 'B')] || os.A || os.B;
      const d = Math.hypot(a.x - oz.x, a.y - oz.y);
      rows.push({ i: a.i, team: side, from: oz.room, disp: +d.toFixed(2), speed: +(d / RUN).toFixed(2) });
    }
    rows.sort((x, y) => y.speed - x.speed);
    console.log('[probe] 首点=' + firstHot + ' 跑动时长=' + RUN + 's（speed=位移/时长，仅对仍在跑的人有效）');
    for (const r of rows) console.log('  #' + r.i + ' ' + r.team + ' from ' + r.from + ' 位移 ' + r.disp + 'm → ' + r.speed + ' m/s');
    const spd = rows.filter(r => r.speed > 1.5).map(r => r.speed);
    if (spd.length) {
      const avg = spd.reduce((s, v) => s + v, 0) / spd.length;
      console.log('[probe] 跑动中 agent 均速 ' + avg.toFixed(2) + ' m/s · P50 ' + spd[Math.floor(spd.length / 2)].toFixed(2) + ' m/s');
    }
    process.exit(0);
  }
  /* --check-assets：核对正统美术在运行时确实进入 IMG 加载链。
     背景：SKAssets 的 core 包清单仅作库存/门禁登记，运行时加载走 TIER1/TIER2/preloadSceneAssets
     三条链；若只登记未接 ensure，则 IMG[k] 恒空、渲染回退代码手画。本模式在 boot 后直接读 IMG。 */
  if (process.argv.includes('--check-assets')) {
    const sandbox = buildSandbox();
    vm.createContext(sandbox);
    loadScripts(sandbox, false);
    sandbox.SKV3.start('spect', null, 'control');
    const IMG = sandbox.SKAssets && sandbox.SKAssets.IMG;
    const targets = {
      ammo_pack: 'assets/ui/ammo-pack.png',
      c4_bomb: 'assets/ui/c4-bomb.png',
    };
    let fail = 0;
    for (const k of Object.keys(targets)) {
      const im = IMG && IMG[k];
      const src = im && im.src ? String(im.src) : '';
      const hit = !!im && src.indexOf(targets[k]) >= 0;
      if (!hit) fail++;
      console.log('[check-assets] ' + k + ' → ' + (hit
        ? 'OK 已进入加载链 src=' + src
        : 'FAIL 未加载（' + (im ? 'src=' + (src || '<空>') : 'IMG[' + k + '] 未定义') + '）'));
    }
    console.log(fail ? '[check-assets] FAIL ' + fail + ' 项未进入运行时加载链' : '[check-assets] PASS 正统美术均已进入运行时加载链');
    process.exit(fail ? 1 : 0);
  }
  /* --check-spawns：用游戏真实 A*（SKGeo.astar）测每个复活点/开局点到热点区的首次入区路径长，
     按 4.0 m/s（MOVE_SPEED）与 3.7 m/s（路径损耗保守值）换算时间，验收「≤12s 可达」 */
  if (process.argv.includes('--check-spawns')) {
    const sandbox = buildSandbox();
    vm.createContext(sandbox);
    loadScripts(sandbox, false);
    sandbox.SKV3.start('spect', null, 'control');
    const mapDef = sandbox.SKMaps.current();
    const ctrl = mapDef.modeAnchors.control;
    const geo = sandbox.SKGeo;
    const roomOf = id => mapDef.rooms.find(r => r.id === id);
    const centerOf = id => {
      const r = roomOf(id);
      return { x: r.rect[0] + r.rect[2] / 2, y: r.rect[1] + r.rect[3] / 2 };
    };
    function zoneEntryDist(path, zone) {
      if (!path || path.length < 2) return -1;
      let d = 0;
      for (let i = 1; i < path.length; i++) {
        const x0 = path[i - 1][0], y0 = path[i - 1][1], x1 = path[i][0], y1 = path[i][1];
        const seg = Math.hypot(x1 - x0, y1 - y0);
        if (geo.inPoly(x1, y1, zone)) {
          let lo = 0, hi = 1;
          for (let it = 0; it < 24; it++) {
            const mid = (lo + hi) / 2;
            const mx = x0 + (x1 - x0) * mid, my = y0 + (y1 - y0) * mid;
            if (geo.inPoly(mx, my, zone)) hi = mid; else lo = mid;
          }
          return d + seg * hi;
        }
        d += seg;
      }
      return -1;
    }
    const rows = [];
    const seen = new Set();
    const addPoint = (hotId, role, tag, p) => {
      if (!p) return;
      const key = hotId + '|' + tag + '|' + p.room + '|' + p.x + ',' + p.y;
      if (seen.has(key)) return;
      seen.add(key);
      const zone = ctrl.zones[hotId].poly;
      const c = centerOf(hotId);
      const path = geo.astar(p.x, p.y, c.x, c.y);
      const dEntry = zoneEntryDist(path, zone);
      const dCenter = path ? path.reduce((s, pt, i) => i ? s + Math.hypot(pt[0] - path[i - 1][0], pt[1] - path[i - 1][1]) : 0, 0) : -1;
      rows.push({ hot: hotId, role, tag, room: p.room, dEntry: +dEntry.toFixed(1), t40: dEntry > 0 ? +(dEntry / 4.0).toFixed(1) : -1, t37: dEntry > 0 ? +(dEntry / 3.7).toFixed(1) : -1, dCenter: +dCenter.toFixed(1) });
    };
    for (const hotId of ctrl.hotspotPool) {
      const set = ctrl.spawns[hotId] || {};
      if (set.good) addPoint(hotId, 'good', 'good', set.good);
      if (set.bad) addPoint(hotId, 'bad', 'bad', set.bad);
      (set.pool || []).forEach((p, i) => addPoint(hotId, 'pool:' + i, 'pool', p));
      const os = ctrl.openSpawns[hotId] || {};
      if (os.A) addPoint(hotId, 'openA', 'open', os.A);
      if (os.B) addPoint(hotId, 'openB', 'open', os.B);
    }
    console.log('[check-spawns] 12s 验收线：t37 ≤ 12.0s（entryDist ≤ 44.4m）；t40 = MOVE_SPEED 4.0 口径');
    let fail = 0;
    for (const hotId of ctrl.hotspotPool) {
      const rs = rows.filter(r => r.hot === hotId);
      console.log('== ' + hotId + ' ==');
      for (const r of rs) {
        const bad = r.t37 < 0 || r.t37 > 12.0;
        if (bad) fail++;
        console.log('  ' + r.role.padEnd(6) + ' ' + r.room.padEnd(10) + ' 入区 ' + r.dEntry + 'm · 到中心 ' + r.dCenter +
          'm · t@4.0=' + r.t40 + 's · t@3.7=' + r.t37 + 's' + (bad ? '  ← 超 12s' : ''));
      }
    }
    console.log(fail ? '[check-spawns] FAIL ' + fail + ' 点超线' : '[check-spawns] 全部 ≤12s PASS');
    process.exit(fail ? 1 : 0);
  }
  const seeds = parseSeeds(arg('seeds', '20270101-20270105'));
  const dt = Math.max(0.05, Math.min(0.2, parseFloat(arg('dt', '0.1')) || 0.1));
  const maxSteps = parseInt(arg('max-steps', '7000'), 10) || 7000;
  const MODE = String(arg('mode', 'control'));
  const workersN = Math.max(1, Math.min(seeds.length, parseInt(arg('workers', String(seeds.length)), 10) || seeds.length));
  const label = String(arg('label', 'run'));
  const OUT = path.resolve(ROOT, arg('out', 'tests/reports/sim-map2-control-' + label + '.json'));

  console.log('[sim-map2-control] label=' + label + ' mode=' + MODE + ' seeds=[' + seeds.join(', ') + '] dt=' + dt +
    ' maxSteps=' + maxSteps + ' workers=' + workersN);

  /* 把 seeds 轮发给 workersN 个 worker */
  const buckets = Array.from({ length: workersN }, () => []);
  seeds.forEach((s, i) => buckets[i % workersN].push(s));

  const results = [];
  let done = 0;
  const t0 = Date.now();
  let pending = buckets.length;
  for (let w = 0; w < buckets.length; w++) {
    if (!buckets[w].length) { continue; }
    const wk = new Worker(__filename, {
      workerData: { seeds: buckets[w], dt, maxSteps, verbose: process.env.SIM_VERBOSE === '1', mode: MODE },
    });
    wk.on('message', msg => {
      for (const r of msg.results) { results.push(r); done++; }
      const last = msg.results[msg.results.length - 1];
      if (last) {
        console.log('[seed ' + last.seed + '] ' + last.winner + ' · ' + last.why +
          ' · ' + last.humScore + ':' + last.aliScore +
          ' · contested ' + last.contestedPct + '% · empty ' + last.emptyPct + '%' +
          ' · shop ' + last.shop.ammo + '/' + last.shop.supplies + '/' + last.shop.armor +
          '  (' + done + '/' + seeds.length + ')');
        if (last.demo) {
          console.log('  └ 爆破: R' + last.demo.round + ' 比分 ' + last.demo.blueScore + ':' + last.demo.redScore +
            ' · phase=' + last.demo.phase + ' · bomb=' + last.demo.bombState +
            ' · 包点 ' + last.demo.sites.map(s2 => s2.key + '(' + s2.room + (s2.hasPoly ? ',poly' : '') + ')').join(' ') +
            ' · 均分credits 蓝' + last.demo.avgCredits.blue + '/红' + last.demo.avgCredits.red +
            ' · 均护甲 蓝' + last.demo.avgArmorHp.blue + '/红' + last.demo.avgArmorHp.red);
        }
      }
    });
    wk.on('error', e => { console.error('[worker ' + w + '] ERROR ' + e.message); process.exitCode = 2; });
    wk.on('exit', code => {
      if (code !== 0 && process.exitCode !== 2) { console.error('[worker ' + w + '] exit ' + code); process.exitCode = code || 1; }
      if (--pending === 0) {
        results.sort((a, b) => a.seed - b.seed);
        /* 汇总 */
        const n = results.length || 1;
        const sum = k => results.reduce((s, r) => s + (r[k] || 0), 0);
        const avg = k => +(sum(k) / n).toFixed(2);
        const wins = { human: 0, alien: 0, timeout: 0 };
        for (const r of results) wins[r.winner] = (wins[r.winner] || 0) + 1;
        const shopAgg = { ammo: 0, supplies: 0, armor: 0 };
        for (const r of results) { shopAgg.ammo += r.shop.ammo; shopAgg.supplies += r.shop.supplies; shopAgg.armor += r.shop.armor; }
        const shopTotal = shopAgg.ammo + shopAgg.supplies + shopAgg.armor;
        const report = {
          meta: {
            label, seeds, dt, maxSteps, workers: workersN,
            generatedAt: new Date().toISOString(),
            method: '纯 Node vm + worker_threads（无 Playwright）· SKV3.start(spect, control) · simGame 真实逻辑',
          },
          aggregate: {
            games: results.length,
            wins,
            completed150: results.filter(r => r.completed150).length,
            avgHumScore: avg('humScore'), avgAliScore: avg('aliScore'),
            avgWinnerScore: +(results.reduce((s, r) => s + Math.max(r.humScore, r.aliScore), 0) / n).toFixed(1),
            avgContestedPct: avg('contestedPct'), avgEmptyPct: avg('emptyPct'),
            avgHumanPct: avg('humanPct'), avgAlienPct: avg('alienPct'),
            contestedAvgSec: +(results.reduce((s, r) => s + r.hotTime.contested, 0) / n).toFixed(1),
            emptyAvgSec: +(results.reduce((s, r) => s + r.hotTime.empty, 0) / n).toFixed(1),
            shop: {
              ammo: shopAgg.ammo, supplies: shopAgg.supplies, armor: shopAgg.armor, total: shopTotal,
              ammoPct: shopTotal ? +((shopAgg.ammo / shopTotal) * 100).toFixed(1) : 0,
              suppliesPct: shopTotal ? +((shopAgg.supplies / shopTotal) * 100).toFixed(1) : 0,
              armorPct: shopTotal ? +((shopAgg.armor / shopTotal) * 100).toFixed(1) : 0,
            },
          },
          results,
        };
        fs.mkdirSync(path.dirname(OUT), { recursive: true });
        fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
        const el = ((Date.now() - t0) / 1000).toFixed(1);
        console.log('\n=== 汇总（' + label + ' · ' + results.length + ' 局 · ' + el + 's） ===');
        console.log('胜负: 人 ' + (wins.human || 0) + ' / 异 ' + (wins.alien || 0) + ' / 超时 ' + (wins.timeout || 0) +
          ' · 打满150分: ' + report.aggregate.completed150 + ' 局');
        console.log('均分: 建 ' + report.aggregate.avgHumScore + ' : 反 ' + report.aggregate.avgAliScore +
          ' · 胜方最高均分 ' + report.aggregate.avgWinnerScore);
        console.log('contested ' + report.aggregate.contestedAvgSec + 's (' + report.aggregate.avgContestedPct + '%) · ' +
          'empty ' + report.aggregate.emptyAvgSec + 's (' + report.aggregate.avgEmptyPct + '%) · ' +
          'human ' + report.aggregate.avgHumanPct + '% · alien ' + report.aggregate.avgAlienPct + '%');
        console.log('商店: ammo ' + shopAgg.ammo + ' (' + report.aggregate.shop.ammoPct + '%) · supplies ' +
          shopAgg.supplies + ' (' + report.aggregate.shop.suppliesPct + '%) · armor ' +
          shopAgg.armor + ' (' + report.aggregate.shop.armorPct + '%)');
        console.log('明细 JSON → ' + path.relative(ROOT, OUT));
      }
    });
  }
} else {
  /* worker：独立 vm 上下文跑分配到的 seeds */
  const { seeds: mySeeds, dt, maxSteps, verbose, mode } = workerData;
  const results = [];
  for (const seed of mySeeds) {
    const r = runOneGame(seed, { dt, maxSteps, verbose, mode });
    results.push(r);
    parentPort.postMessage({ results: [r] });
  }
}

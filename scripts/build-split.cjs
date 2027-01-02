#!/usr/bin/env node
'use strict';

/* ============================================================================
 * scripts/build-split.cjs · 《新返航录》V5.0 双网页分包构建脚本（零依赖）
 * ----------------------------------------------------------------------------
 * 用法：
 *   node scripts/build-split.cjs deck1   # 仅构建上层舰岛版 → dist/deck1/
 *   node scripts/build-split.cjs deck2   # 仅构建下层战区版 → dist/deck2/
 *   node scripts/build-split.cjs all     # 同时构建双站点
 * 可选环境变量：
 *   SK_DECK1_URL  上层舰岛站点 URL（默认 https://returnlog.pages.dev）
 *   SK_DECK2_URL  下层战区站点 URL（默认 https://returnlog-deck2.pages.dev）
 * ============================================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const DIST_ROOT = path.join(ROOT, 'dist');

const DECK1_URL = (process.env.SK_DECK1_URL || 'https://returnlog-anliu.pages.dev').replace(/\/+$/, '');
const DECK2_URL = (process.env.SK_DECK2_URL || 'https://returnlog-huobing.pages.dev').replace(/\/+$/, '');

const TARGETS = {
  deck1: {
    id: 'deck1',
    mapId: 'map1',
    allowedModes: ['trio', 'classic', 'expedition', 'bio'],
    title: '新返航录 · 暗流',
    subtitle: 'DECK 01 · 暗流',
    pageTitle: '新返航录 · 暗流（DECK 01）',
    ogDescription: '《新返航录 · 暗流》（DECK 01）：经典局、盲鬼局、探险与上层生化，零依赖网页本体。',
    peerUrl: DECK2_URL,
    storagePrefix: 'sk_d1_',
    excludeDirs: [
      'assets/portfolio',
      'assets/scene/map2',
    ],
    excludeFiles: new Set([
      'assets/MANIFEST.json',
      'assets/scene/v4/map2-lit.webp',
      'assets/scene/v4/space-bg-map2.webp',
      'assets/scene/v4/tex/map2-door-panel.webp',
      'assets/minigame/c4-plant-sheet.webp',
      'assets/ui/bg-deck2-tactical.webp',
      'assets/ui/c4-bomb.png',
      'assets/npc/npc-tactical.webp',
    ]),
    minigameKeepOnly: null,
  },
  deck2: {
    id: 'deck2',
    mapId: 'map2',
    allowedModes: ['control', 'demolition', 'brawl', 'escort', 'bio'],
    title: '新返航录 · 火并',
    subtitle: 'DECK 02 · 火并',
    pageTitle: '新返航录 · 火并（DECK 02）',
    ogDescription: '《新返航录 · 火并》（DECK 02）：热点争夺、爆破模式、核心守卫、护送 VIP 与下层生化，零依赖网页本体。',
    peerUrl: DECK1_URL,
    storagePrefix: 'sk_d2_',
    excludeDirs: [
      'assets/portfolio',
      'assets/scene/cozy',
      'assets/scene/map2/tiles',
    ],
    excludeFiles: new Set([
      'assets/MANIFEST.json',
      'assets/scene/v4/base-lit.webp',
      'assets/scene/v4/space-bg.webp',
      'assets/scene/v4/hull-deck.webp',
      'assets/scene/v4/corridor-deck.webp',
      'assets/scene/v4/tex/map2-door-panel.webp',
      'assets/ui/bg-deck1-ops.webp',
      'assets/npc/npc-social.webp',
    ]),
    minigameKeepOnly: new Set([
      'assets/minigame/c4-plant-sheet.webp',
    ]),
  },
};

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function shouldExcludeAsset(relPosix, cfg) {
  const segs = relPosix.split('/');
  for (let i = 1; i < segs.length; i++) {
    if (segs[i].startsWith('_') || segs[i] === 'raw') return true;
  }
  const lower = relPosix.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.txt')) return true;
  if (/^assets\/scene\/v4\/facility\/.*(?:-c[0-2]|corr-wall-3)\.webp$/i.test(relPosix)) return true;
  for (const dir of cfg.excludeDirs) {
    if (relPosix === dir || relPosix.startsWith(dir + '/')) return true;
  }
  if (cfg.excludeFiles.has(relPosix)) return true;
  if (cfg.minigameKeepOnly && relPosix.startsWith('assets/minigame/')) {
    return !cfg.minigameKeepOnly.has(relPosix);
  }
  return false;
}

function copyTree(srcDir, dstDir, relBase, filterFn) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    const relPosix = toPosix(path.join(relBase, entry.name));
    if (filterFn && filterFn(relPosix, entry.isDirectory())) continue;
    if (entry.isDirectory()) {
      copyTree(srcPath, dstPath, relPosix, filterFn);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function buildIndexHtml(rawHtml, cfg) {
  let html = rawHtml;
  const releaseObj = {
    id: cfg.id,
    mapId: cfg.mapId,
    allowedModes: cfg.allowedModes,
    title: cfg.title,
    subtitle: cfg.subtitle,
    peerUrl: cfg.peerUrl,
    storagePrefix: cfg.storagePrefix,
  };
  const injectScript = `<script>window.SKRelease = Object.freeze(${JSON.stringify(releaseObj)});</script>`;
  const ogMeta = [
    `<meta property="og:title" content="${cfg.pageTitle}">`,
    `<meta property="og:description" content="${cfg.ogDescription}">`,
  ].join('\n');

  html = html.replace(
    /<meta charset="utf-8">/i,
    `<meta charset="utf-8">\n${injectScript}\n${ogMeta}`
  );
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${cfg.pageTitle}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*">/i,
    `<meta name="description" content="${cfg.ogDescription}">`
  );

  // 移除非当前甲板的新手教程卡片，避免引用另一层底图导致 404
  const inactiveDeck = cfg.mapId === 'map1' ? 'map2' : 'map1';
  const tutRe = new RegExp(
    `\\s*<article class="tut-card"[^>]*data-tut-deck="${inactiveDeck}"[^>]*>[\\s\\S]*?<\\/article>`,
    'g'
  );
  html = html.replace(tutRe, '');

  // deck2 预加载改指向 map2 底图与下层深空背景
  if (cfg.mapId === 'map2') {
    html = html.replace(
      /<link rel="preload" as="image" href="assets\/scene\/v4\/base-lit\.webp">/i,
      '<link rel="preload" as="image" href="assets/scene/v4/map2-lit.webp">'
    );
    html = html.replace(
      /<link rel="preload" as="image" href="assets\/scene\/v4\/space-bg\.webp">/i,
      '<link rel="preload" as="image" href="assets/scene/v4/space-bg-map2.webp">'
    );
  }
  return html;
}

function patchLobbyCss(cssPath, cfg) {
  if (!fs.existsSync(cssPath)) return;
  let css = fs.readFileSync(cssPath, 'utf8');
  if (cfg.id === 'deck1') {
    css = css.replace(/bg-deck2-tactical\.webp/g, 'bg-deck1-ops.webp');
  } else if (cfg.id === 'deck2') {
    css = css.replace(/bg-deck1-ops\.webp/g, 'bg-deck2-tactical.webp');
  }
  fs.writeFileSync(cssPath, css, 'utf8');
}

function buildHeaders(rawHeaders) {
  const origins = new Set([
    'https://returnlog.pages.dev',
    'https://returnlog-anliu.pages.dev',
    'https://returnlog-huobing.pages.dev',
  ]);
  for (const u of [DECK1_URL, DECK2_URL]) {
    try { origins.add(new URL(u).origin); } catch (_) {}
  }
  return rawHeaders.replace(/(connect-src\s+[^;\r\n]+)/i, (m) => {
    let out = m;
    for (const orig of origins) {
      if (!out.includes(orig)) out += ' ' + orig;
    }
    return out;
  });
}

function walkFiles(dir, relBase = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walkFiles(full, rel));
    else if (entry.isFile()) out.push({ full, rel, size: fs.statSync(full).size });
  }
  return out;
}

function stripQueryHash(u) {
  return String(u || '').split('#')[0].split('?')[0].trim();
}

function isLocalAssetRef(u) {
  if (!u) return false;
  if (/^(https?:|data:|blob:|mailto:|tel:|javascript:|#)/i.test(u)) return false;
  return true;
}

function collectRuntimeAssetsFromAssetsJs(outDir, cfg) {
  const sandbox = {
    window: null,
    globalThis: null,
    document: { getElementById: () => null, addEventListener: () => {} },
    location: { protocol: 'https:', search: '?test=1' },
    Image: function () { this.addEventListener = () => {}; },
    Audio: function () {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    addEventListener: () => {},
    console,
    SKRelease: Object.freeze({
      id: cfg.id,
      mapId: cfg.mapId,
      allowedModes: cfg.allowedModes,
      title: cfg.title,
      peerUrl: cfg.peerUrl,
      storagePrefix: cfg.storagePrefix,
    }),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  const scripts = [
    'js/data/map.js',
    'js/data/maps/map1.js',
    'js/data/maps/map2.js',
    'js/data/maps/registry.js',
    'js/engine/assets.js',
  ];
  for (const rel of scripts) {
    const code = fs.readFileSync(path.join(outDir, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }

  const SA = sandbox.SKAssets;
  const refs = [];
  const norm = (src) => {
    const s = stripQueryHash(src);
    if (!s) return '';
    return /^(assets\/|audio\/|js\/|css\/)/.test(s) ? s : `assets/scene/${s}`;
  };

  for (const k of Object.keys(SA.TIER1_IMGS || {})) {
    refs.push({ src: norm(SA.TIER1_IMGS[k]), opt: (k === 'space_bg' || k === 'holo_ship'), from: `TIER1:${k}` });
  }
  for (const k of Object.keys(SA.TIER2_IMGS || {})) {
    refs.push({ src: norm(SA.TIER2_IMGS[k]), opt: true, from: `TIER2:${k}` });
  }
  for (const k of Object.keys(SA.SFX || {})) {
    for (const u of SA.SFX[k]) refs.push({ src: norm(u), opt: false, from: `SFX:${k}` });
  }
  if (SA.BGM) refs.push({ src: norm(SA.BGM), opt: false, from: 'BGM' });

  for (const packId of (SA.PACKS || [])) {
    const items = SA.getPackAssets(packId) || [];
    for (const it of items) {
      refs.push({ src: norm(it.src), opt: !!it.opt, from: `PACK:${packId}:${it.k}` });
    }
  }
  return refs;
}

function runZero404Gate(outDir, cfg) {
  const missing = [];
  const seen = new Set();

  function checkRef(relPath, from, opt) {
    const clean = stripQueryHash(relPath).replace(/^\.\/+/, '');
    if (!isLocalAssetRef(clean)) return;
    const key = `${clean}::${from}`;
    if (seen.has(key)) return;
    seen.add(key);
    const dstPath = path.join(outDir, clean);
    if (!fs.existsSync(dstPath)) {
      const existsInRoot = fs.existsSync(path.join(ROOT, clean));
      // 若为未入仓的可选占位图（源仓库本身也不存在且标记 opt:true），跳过
      if (opt && !existsInRoot) return;
      missing.push({ path: clean, from, opt: !!opt });
    }
  }

  // 1. 静态扫描 index.html 中的 src / href
  const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  for (const m of html.matchAll(/\b(?:src|href)="([^"]+)"/gi)) {
    checkRef(m[1], 'index.html', false);
  }

  // 2. 静态扫描 css/ 中的 url(...)
  const cssFiles = walkFiles(path.join(outDir, 'css'), 'css').filter((f) => f.rel.endsWith('.css'));
  for (const cf of cssFiles) {
    const cssText = fs.readFileSync(cf.full, 'utf8');
    const cssDir = path.dirname(cf.rel);
    for (const m of cssText.matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi)) {
      const rawUrl = stripQueryHash(m[1]);
      if (!isLocalAssetRef(rawUrl)) continue;
      const resolved = toPosix(path.normalize(path.join(cssDir, rawUrl)));
      checkRef(resolved, cf.rel, false);
    }
  }

  // 3. 动态求值 assets.js 在当前 SKRelease 下的全部资源路径
  const runtimeRefs = collectRuntimeAssetsFromAssetsJs(outDir, cfg);
  for (const r of runtimeRefs) {
    checkRef(r.src, r.from, r.opt);
  }

  if (missing.length > 0) {
    console.error(`\n[0-404 GATE FAILED] ${cfg.id} 缺失 ${missing.length} 项资源：`);
    for (const m of missing) {
      console.error(`  - ${m.path}  (referenced by ${m.from})`);
    }
    return false;
  }
  return true;
}

function fmtMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function printSizeReport(outDir, cfg) {
  const files = walkFiles(outDir);
  let total = 0;
  const buckets = new Map();
  for (const f of files) {
    total += f.size;
    const top = f.rel.includes('/') ? f.rel.split('/')[0] : '(root)';
    buckets.set(top, (buckets.get(top) || 0) + f.size);
  }
  console.log(`\n=== [${cfg.id}] 体积报告 (${outDir}) ===`);
  console.log(`  总文件数: ${files.length} | 总大小: ${fmtMB(total)}`);
  const sorted = [...buckets.entries()].sort((a, b) => b[1] - a[1]);
  for (const [k, sz] of sorted) {
    console.log(`  - ${k.padEnd(10)} ${fmtMB(sz)}`);
  }
  return total;
}

function buildTarget(targetId) {
  const cfg = TARGETS[targetId];
  if (!cfg) {
    console.error(`未知构建目标: ${targetId}（可选: deck1 | deck2 | all）`);
    process.exit(1);
  }

  const outDir = path.join(DIST_ROOT, cfg.id);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 1. 拷贝核心静态目录
  copyTree(path.join(ROOT, 'js'), path.join(outDir, 'js'), 'js');
  copyTree(path.join(ROOT, 'css'), path.join(outDir, 'css'), 'css');
  copyTree(path.join(ROOT, 'audio'), path.join(outDir, 'audio'), 'audio', (relPosix) => {
    const lower = relPosix.toLowerCase();
    return lower.endsWith('.md') || lower.endsWith('.txt');
  });

  // 2. 按清单过滤拷贝 assets/
  copyTree(path.join(ROOT, 'assets'), path.join(outDir, 'assets'), 'assets', (relPosix) => {
    return shouldExcludeAsset(relPosix, cfg);
  });

  // 3. 写入注入 SKRelease 后的 index.html
  const rawHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  fs.writeFileSync(path.join(outDir, 'index.html'), buildIndexHtml(rawHtml, cfg), 'utf8');

  // 4. 修正 css/lobby.css 里的另一层底图引用，保证 CSS 零 404
  patchLobbyCss(path.join(outDir, 'css', 'lobby.css'), cfg);

  // 5. 拷贝并同步 _headers 安全头
  const headersPath = path.join(ROOT, '_headers');
  if (fs.existsSync(headersPath)) {
    const rawHeaders = fs.readFileSync(headersPath, 'utf8');
    fs.writeFileSync(path.join(outDir, '_headers'), buildHeaders(rawHeaders), 'utf8');
  }

  // 6. 体积报告 + 0-404 门禁校验
  printSizeReport(outDir, cfg);
  const ok = runZero404Gate(outDir, cfg);
  if (!ok) process.exit(1);
  console.log(`[OK] ${cfg.id} 构建完成且 0-404 资产门禁通过。`);
}

function main() {
  const arg = (process.argv[2] || '').trim().toLowerCase();
  if (arg === 'all') {
    buildTarget('deck1');
    buildTarget('deck2');
  } else if (arg === 'deck1' || arg === 'deck2') {
    buildTarget(arg);
  } else {
    console.error('用法: node scripts/build-split.cjs <deck1|deck2|all>');
    process.exit(1);
  }
}

main();

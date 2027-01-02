#!/usr/bin/env node
/* =====================================================================
 * 新返航录 · 全自动 UI + 全模式进局 + 全任务端到端实测脚本
 * ---------------------------------------------------------------------
 * 用法：
 *   npm run test:ui
 *   node tests/ui-e2e-audit.cjs [--skip-tasks] [--skip-plate-check]
 *
 * 覆盖流程：
 *   1. 主页 UI 全分组/子模式点击路由与 CSS 可见性实测（防跳组/穿透/重复/旧名）
 *   2. 主页弹窗交互（设置 / 反馈 / 图文指南）打开与关闭零报错
 *   3. 全部 8 个可玩模式真实点击“进入舱段”进局烟雾测试（零 JS 报错、零 404）
 *   4. 全部 26 个任务 + 配电室电闸实拍截图 + 贴图/热区/重叠/越界/NaN 校验
 *   5. 板数据快照一致性校验（tests/plate/validate.cjs）
 * ===================================================================== */
'use strict';

const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SHOT_DIR = path.join(ROOT, 'tests', 'screenshots', 'ui-audit');
const REPORT_PATH = path.join(ROOT, 'tests', 'reports', 'ui-audit-latest.md');
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });

const SKIP_TASKS = process.argv.includes('--skip-tasks');
const SKIP_PLATE = process.argv.includes('--skip-plate-check');

const { chromium } = require('playwright-core');

const checks = [];
function assert(cond, category, msg, detail) {
  checks.push({ ok: !!cond, category, msg, detail: detail || '' });
  const tag = cond ? 'PASS' : 'FAIL';
  console.log(`  [${tag}] (${category}) ${msg}${detail ? ' — ' + detail : ''}`);
}

function rectOverlapArea(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

(async () => {
  const tStart = Date.now();
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push('PAGEERROR: ' + e.message));
  page.on('requestfailed', req => {
    const err = req.failure()?.errorText || '';
    if (err === 'net::ERR_ABORTED') return;
    pageErrors.push('REQFAIL: ' + req.url() + ' (' + err + ')');
  });
  page.on('console', m => {
    if (m.type() === 'error') pageErrors.push('CONSOLE: ' + m.text());
  });

  const url = 'file:///' + ROOT.replace(/\\/g, '/') + '/index.html?test';
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(700);

  /* 新玩家默认：WASD 操控 + 敌我 AI 均低难度（sk.settings.rev=2 首次迁移） */
  {
    const defs = await page.evaluate(() => ({
      s: window.SKSettings.get(),
      homeEnemy: (document.querySelector('#home-ai-diff [data-ai-diff-group="enemy"] button.sel') || {}).getAttribute ? document.querySelector('#home-ai-diff [data-ai-diff-group="enemy"] button.sel').getAttribute('data-ai-diff') : null,
      homeAlly: (document.querySelector('#home-ai-diff [data-ai-diff-group="ally"] button.sel') || {}).getAttribute ? document.querySelector('#home-ai-diff [data-ai-diff-group="ally"] button.sel').getAttribute('data-ai-diff') : null,
      ctrl: (document.getElementById('set-control-mode') || {}).value
    }));
    assert(defs.s.controlMode === 'wasd' && defs.s.enemyAiDiff === 'low' && defs.s.allyAiDiff === 'low' && defs.homeEnemy === 'low' && defs.homeAlly === 'low' && defs.ctrl === 'wasd',
      '默认设置', '新玩家默认 WASD 操控且敌我 AI 均为低难度（首页与设置面板同步选中）', JSON.stringify(defs));
  }

  console.log('\n== 1. 主页 UI 模式分组与路由解耦实测 ==');

  const dupCheck = await page.evaluate(() => {
    const map = {};
    document.querySelectorAll('#home-mode [data-mode]').forEach(el => {
      const m = el.getAttribute('data-mode');
      const panel = el.closest('[data-group-panel]');
      const grp = panel ? panel.getAttribute('data-group-panel') : 'none';
      const mp = el.getAttribute('data-map') || '';
      (map[m] = map[m] || []).push(grp + '@' + mp);
    });
    const bad = [];
    for (const [m, arr] of Object.entries(map)) {
      if (m === 'bio') {
        if (arr.length !== 2 || !arr.includes('deck1@map1') || !arr.includes('deck2@map2')) bad.push(m + ':' + arr.join(','));
      } else if (arr.length !== 1) {
        bad.push(m + ':' + arr.join(','));
      }
    }
    return bad;
  });
  assert(dupCheck.length === 0, '主页结构', '模式卡唯一绑定战区与地图（bio 双层各一张且以 data-map 区分）', dupCheck.length ? JSON.stringify(dupCheck) : '');

  const iaCheck = await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('#home-mode-groups [data-mode-group]')).map(x => x.getAttribute('data-mode-group'));
    const sel = document.querySelector('#home-mode-groups [data-mode-group].sel');
    const ext = Array.from(document.querySelectorAll('#cfg-extension-strip .mode-dev')).map(x => ({
      m: x.getAttribute('data-mode'), dis: x.getAttribute('aria-disabled'), cls: x.classList.contains('mode-dev')
    }));
    return {
      tabs, def: sel && sel.getAttribute('data-mode-group'),
      hasHomeMap: !!document.getElementById('home-map'),
      hasCfgMapList: !!document.getElementById('cfg-map-list'),
      defaultMap: window.SKMaps && window.SKMaps.current ? (window.SKMaps.current() || {}).id : null,
      ext
    };
  });
  assert(JSON.stringify(iaCheck.tabs) === JSON.stringify(['deck2', 'deck1']), '信息架构', '顶栏仅「下层战区 · DECK 02」「上层舰岛 · DECK 01」2 个战区 Tab', iaCheck.tabs.join(','));
  assert(iaCheck.def === 'deck2' && iaCheck.defaultMap === 'map2', '信息架构', '默认选中 deck2（下层战区）且地图同步为 map2', 'def=' + iaCheck.def + ' map=' + iaCheck.defaultMap);
  assert(!iaCheck.hasHomeMap && !iaCheck.hasCfgMapList, '信息架构', '右栏已移除「选择地图」模块（无 #home-map / #cfg-map-list）');
  assert(iaCheck.ext.length === 2 && iaCheck.ext.every(x => x.dis === 'true' && x.cls) && iaCheck.ext.some(x => x.m === 'expedition') && iaCheck.ext.some(x => x.m === 'online'),
    '信息架构', '底部共享置灰扩展区同时存在 expedition（独立 DLC）与 online（联机预告）', iaCheck.ext.map(x => x.m).join(','));

  const legacyText = await page.evaluate(() => {
    const hits = [];
    for (const id of ['home', 'feedback']) {
      const el = document.getElementById(id);
      if (el && /人\s*鬼\s*大\s*战/.test(el.textContent || '')) hits.push('#' + id);
    }
    return hits;
  });
  assert(legacyText.length === 0, '主页文案', '无残留旧名“人鬼大战”', legacyText.join(', '));

  const escapeStandalone = await page.evaluate(() => !!document.querySelector('#home-mode [data-mode="escape"]'));
  assert(!escapeStandalone, '模式合并', '黑夜逃生已合并进肉鸽探险，主页无独立 escape 按钮');

  const airlockBrightMap = await page.evaluate(() => {
    const r = (window.SKMapData && window.SKMapData.rooms || []).find(x => x.id === 'airlock');
    return !!(r && r.light === 'bright');
  });
  assert(airlockBrightMap, '地图光照', '气闸(airlock)在 SKMapData 中为默认亮房 (light=bright)');

  /* 双战区矩阵：deck2 → map2；deck1 → map1；bio 依卡片 data-map 锁定对应甲板 */
  const groups = ['deck2', 'deck1'];
  const GRP_MAP = { deck2: 'map2', deck1: 'map1' };
  const GRP_TAG = { deck2: 'DECK 02 · 下层战区', deck1: 'DECK 01 · 上层舰岛' };
  const allPlayableModes = [];

  for (const grp of groups) {
    const expMap = GRP_MAP[grp];
    await page.dispatchEvent(`[data-mode-group="${grp}"]`, 'click');
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(SHOT_DIR, `home_group_${grp}.png`) });

    const grpState = await page.evaluate((g) => {
      const activeGrp = document.querySelector('[data-mode-group].sel')?.getAttribute('data-mode-group');
      const panel = document.querySelector(`[data-group-panel="${g}"]`);
      const visiblePanels = Array.from(document.querySelectorAll('[data-group-panel]'))
        .filter(p => !p.hidden && getComputedStyle(p).display !== 'none')
        .map(p => p.getAttribute('data-group-panel'));
      const visiblePanel = panel && !panel.hidden && getComputedStyle(panel).display !== 'none' && visiblePanels.length === 1;
      const selModes = panel ? Array.from(panel.querySelectorAll('[data-mode].sel')).map(x => x.getAttribute('data-mode')) : [];
      const allModes = panel ? Array.from(panel.querySelectorAll('[data-mode]')).map(x => ({
        mode: x.getAttribute('data-mode'),
        map: x.getAttribute('data-map') || '',
        disabled: x.getAttribute('aria-disabled') === 'true' || x.classList.contains('mode-dev'),
        text: (x.querySelector('b')?.textContent || '').trim()
      })) : [];
      return {
        activeGrp, visiblePanel, visiblePanels, selModes, allModes,
        map: window.SKMaps.current().id,
        tag: (document.getElementById('cfg-cur-map-tag') || {}).textContent || ''
      };
    }, grp);

    assert(grpState.activeGrp === grp && grpState.visiblePanel, '分组切换', `切换到分组 ${grp} 仅当前面板可见`, `visible=${grpState.visiblePanels.join(',')}`);
    assert(grpState.selModes.length === 1, '默认选中', `分组 ${grp} 切换后恰有 1 个默认选中子模式`, grpState.selModes.join(','));
    assert(grpState.map === expMap && grpState.tag === GRP_TAG[grp], '战区切图', `切换到 ${grp} 同步 SKMaps.current()=${expMap} 与顶栏地图标签`, `map=${grpState.map} tag=${grpState.tag}`);

    for (const item of grpState.allModes) {
      if (item.disabled) continue;
      const expItemMap = item.map || expMap;
      allPlayableModes.push({ grp, mode: item.mode, name: item.text, expectedMap: expItemMap });
      await page.dispatchEvent(`[data-group-panel="${grp}"] [data-mode="${item.mode}"]`, 'click');
      await page.waitForTimeout(150);

      const after = await page.evaluate((g) => {
        const activeGrp = document.querySelector('[data-mode-group].sel')?.getAttribute('data-mode-group');
        const visiblePanels = Array.from(document.querySelectorAll('[data-group-panel]'))
          .filter(p => !p.hidden && getComputedStyle(p).display !== 'none')
          .map(p => p.getAttribute('data-group-panel'));
        const selInGrp = Array.from(document.querySelectorAll(`[data-group-panel="${g}"] [data-mode].sel`))
          .map(x => x.getAttribute('data-mode'));
        const coreDurVisible = !document.getElementById('home-core-dur')?.hidden;
        return {
          activeGrp, visiblePanels, selInGrp, coreDurVisible,
          map: window.SKMaps.current().id,
          tag: (document.getElementById('cfg-cur-map-tag') || {}).textContent || '',
          selAll: Array.from(document.querySelectorAll('#home-mode [data-mode].sel')).map(x => x.getAttribute('data-mode') + '@' + x.getAttribute('data-map'))
        };
      }, grp);

      assert(
        after.activeGrp === grp && after.visiblePanels.length === 1 && after.visiblePanels[0] === grp,
        '模式不跳组',
        `点击 ${grp}/${item.text}(${item.mode}) 留在当前分组`,
        `activeGrp=${after.activeGrp}, visible=${after.visiblePanels.join(',')}`
      );
      assert(
        after.selInGrp.length === 1 && after.selInGrp[0] === item.mode && after.selAll.length === 1,
        '子模式选中',
        `${grp}/${item.text}(${item.mode}) 正确高亮（全页唯一选中，bio 不串层）`,
        `sel=${after.selAll.join(',')}`
      );
      assert(
        after.map === expItemMap && after.tag === GRP_TAG[grp],
        '模式锁图',
        `点击 ${grp}/${item.text}(${item.mode}) 将出征地图锁定为 ${expItemMap}`,
        `map=${after.map} tag=${after.tag}`
      );

      if (item.mode === 'brawl') {
        assert(after.coreDurVisible, '守卫核心子项', '选中人类守卫核心时展开守卫时长选项');
        await page.screenshot({ path: path.join(SHOT_DIR, `home_tactical_brawl.png`) });
      }
    }
  }

  /* 点击置灰扩展条不得触发切模式或开局 */
  {
    const before = await page.evaluate(() => ({
      map: window.SKMaps.current().id,
      sels: Array.from(document.querySelectorAll('#home-mode [data-mode].sel')).map(x => x.getAttribute('data-mode') + '@' + x.getAttribute('data-map')).join(',')
    }));
    await page.evaluate(() => {
      document.querySelector('#cfg-extension-strip [data-mode="expedition"]')?.click();
      document.querySelector('#cfg-extension-strip [data-mode="online"]')?.click();
    });
    await page.waitForTimeout(120);
    const after = await page.evaluate(() => ({
      map: window.SKMaps.current().id,
      sels: Array.from(document.querySelectorAll('#home-mode [data-mode].sel')).map(x => x.getAttribute('data-mode') + '@' + x.getAttribute('data-map')).join(','),
      inGame: !!(window.SKV3 && window.SKV3._t && window.SKV3._t.G && window.SKV3._t.G())
    }));
    assert(after.map === before.map && after.sels === before.sels && !after.inGame && !/expedition|online/.test(after.sels),
      '置灰扩展', '点击 expedition / online 置灰条不触发切模式或开局', `map=${after.map} sel=${after.sels}`);
  }

  /* 1080p 视口：右栏无「选择地图」后无需滚屏即可看到并点击底部实心「立即出击」 */
  {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(160);
    await page.evaluate(() => { const t = document.getElementById('lobby-mode-trigger'); if (t) t.click(); });
    await page.waitForTimeout(220);
    const fit = await page.evaluate(() => {
      const ov = document.getElementById('lobby-pop-config');
      const btn = document.getElementById('cfg-launch-btn');
      const sc = ov ? ov.querySelector('.cfg-right-scroll') : null;
      const r = btn ? btn.getBoundingClientRect() : null;
      return {
        open: !!(ov && !ov.hidden),
        inView: !!r && r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth,
        scrollFree: !sc || sc.scrollHeight <= sc.clientHeight + 1,
        ctaH: r ? Math.round(r.height) : 0,
        bg: btn ? getComputedStyle(btn).backgroundColor : ''
      };
    });
    await page.screenshot({ path: path.join(SHOT_DIR, 'home_cfg_1080p.png') });
    assert(fit.open && fit.inView && fit.scrollFree && fit.ctaH >= 50, '1080p 配置台', '右栏默认无需滚动即可点击底部实心「立即出击」', JSON.stringify(fit));
    await page.evaluate(() => { const b = document.querySelector('#lobby-pop-config [data-close-drawer]'); if (b) b.click(); });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(180);
  }

  /* 实景大厅重型垂梯切层（map1↔map2）NPC 过滤：map1 3 名（伊泽/老周/Astra），map2 3 名（Kesa/老周/Astra） */
  {
    const errBefore = pageErrors.length;
    const npcOnMap = async (mid) => {
      await page.evaluate((id) => { window.SKMaps.use(id); }, mid);
      await page.waitForTimeout(260);
      return page.evaluate(() => {
        const walk = window.SKLobbyWalk;
        const ids = (walk && walk.activeNpcIds) ? walk.activeNpcIds() : [];
        const tags = Array.from(document.querySelectorAll('#lobby-seat-tags .seat-tag')).map(b => ({
          label: b.textContent, vis: b.style.display !== 'none'
        }));
        return {
          map: window.SKMaps.current().id, ids,
          visLabels: tags.filter(t => t.vis).map(t => t.label),
          socialTagVis: tags.some(t => t.label.indexOf('伊泽') >= 0 && t.vis),
          grp: document.querySelector('[data-mode-group].sel')?.getAttribute('data-mode-group'),
          tag: (document.getElementById('cfg-cur-map-tag') || {}).textContent || ''
        };
      });
    };
    const m1 = await npcOnMap('map1');
    const m2 = await npcOnMap('map2');
    const m1b = await npcOnMap('map1');
    assert(m1.map === 'map1' && m1.ids.length === 3 && m1.ids.includes('social') && m1.ids.includes('core_bio') && m1.ids.includes('expedition') && !m1.ids.includes('tactical_pvp') && m1.visLabels.length <= 3,
      '大厅切层', '抵达 map1 刷新 3 名 NPC（伊泽/老周/Astra）', JSON.stringify({ ids: m1.ids, vis: m1.visLabels.length }));
    assert(m2.map === 'map2' && m2.ids.length === 3 && m2.ids.includes('tactical_pvp') && m2.ids.includes('expedition') && m2.ids.includes('core_bio') && !m2.ids.includes('social') && !m2.socialTagVis && m2.visLabels.every(l => l.indexOf('伊泽') < 0) && m2.visLabels.length <= 3,
      '大厅切层', '抵达 map2 刷新 3 名 NPC（Kesa/老周/Astra，伊泽留守上层不绘制/不参与交互）', JSON.stringify({ ids: m2.ids, vis: m2.visLabels.length }));
    assert(m2.grp === 'deck2' && m2.tag === 'DECK 02 · 下层战区' && m1b.grp === 'deck1' && m1b.tag === 'DECK 01 · 上层舰岛',
      '大厅切层', '切层后战区 Tab 与顶栏地图标签随所在甲板同步', `${m1b.grp}/${m1b.tag} → ${m2.grp}/${m2.tag}`);
    assert(pageErrors.length === errBefore, '大厅切层', '垂梯往返切层零 pageerror / console.error', pageErrors.slice(errBefore).join('; '));

    // 对话态防撞与铭牌聚焦回归：进入 NPC 对话时隐藏底边 HUD、对话框收窄 <= 860px、非当前 NPC 铭牌压暗至 0.25，退出自动恢复
    const dlgUiCheck = await page.evaluate(() => {
      if (window.SKLobbyWalk && window.SKLobbyWalk.closeAllDrawers) window.SKLobbyWalk.closeAllDrawers();
      if (window.SKMaps && window.SKMaps.use) window.SKMaps.use('map2');
      if (window.SKLobbyWalk && window.SKLobbyWalk.talkTo) window.SKLobbyWalk.talkTo('tactical_pvp');
      const pick = document.getElementById('pick');
      const dlg = document.getElementById('lobby-dlg');
      const hint = document.querySelector('#pick .hud-walk-hint');
      const dock = document.getElementById('lobby-launch-dock');
      const rect = dlg ? dlg.getBoundingClientRect() : { width: 0 };
      const hintHidden = !!(hint && (getComputedStyle(hint).display === 'none' || getComputedStyle(hint).visibility === 'hidden'));
      const dockHidden = !!(dock && (getComputedStyle(dock).display === 'none' || getComputedStyle(dock).visibility === 'hidden'));
      const openOk = !!(pick && pick.classList.contains('dlg-open') && dlg && !dlg.hidden && rect.width > 0 && rect.width <= 864);
      if (window.SKLobbyWalk && window.SKLobbyWalk.closeAllDrawers) window.SKLobbyWalk.closeAllDrawers();
      const restored = !!(pick && !pick.classList.contains('dlg-open') && dock && getComputedStyle(dock).display !== 'none' && getComputedStyle(dock).visibility !== 'hidden');
      return { openOk, width: Math.round(rect.width), hintHidden, dockHidden, restored };
    });
    assert(dlgUiCheck.openOk && dlgUiCheck.hintHidden && dlgUiCheck.dockHidden && dlgUiCheck.restored,
      'NPC 对话态 UI', '对话态隐藏底边 HUD 防撞车、居中宽度 <=860px、退出自动恢复', JSON.stringify(dlgUiCheck));
  }

  console.log('\n== 2. 全屏功能页弹窗交互 + 1280×720 矮屏几何实测（设置 / 反馈 / 名单 / 教程 / 配置台） ==');
  {
    const errBefore = pageErrors.length;
    const pageSpecs = [
      ['settings', '[data-lobby-action="settings"]', '#settings', '#set-exit'],
      ['feedback', '[data-lobby-action="feedback"]', '#feedback', '#fb-submit'],
      ['roster', '[data-lobby-action="roster"]', '#lobby-pop-roster', ''],
      ['tutorial', '[data-lobby-action="tutorial"]', '#lobby-pop-tut', '.tut-card-cta'],
      ['config', '[data-lobby-action="allmodes"]', '#lobby-pop-config', '#cfg-launch-btn']
    ];
    const geo = {};
    for (const [key, opener, ovSel, bottomSel] of pageSpecs) {
      const opened = await page.evaluate(([openSel]) => {
        if (window.SKLobbyWalk && window.SKLobbyWalk.closeAllDrawers) window.SKLobbyWalk.closeAllDrawers();
        const b = document.querySelector(openSel);
        if (b) b.click();
        return !!b;
      }, [opener]);
      await page.waitForTimeout(120);
      geo[key] = await page.evaluate(([oSel, bSel, clicked]) => {
        const ov = document.querySelector(oSel);
        if (!ov) return { open: false, clicked };
        const cs = getComputedStyle(ov);
        const open = !ov.hidden && cs.display !== 'none' && !ov.classList.contains('hide');
        const rect = ov.getBoundingClientRect();
        const main = ov.querySelector('.fs-main') || ov.querySelector('.cfg-body') || ov;
        const header = ov.querySelector('.fs-header, .cfg-header');
        const hr = header ? header.getBoundingClientRect() : null;
        const first = main ? main.querySelector(':scope > *') : null;
        const fr = first ? first.getBoundingClientRect() : null;
        let bottomBtn = bSel ? (Array.from(ov.querySelectorAll(bSel)).filter(x => x.getClientRects().length).pop() || null) : null;
        if (!bottomBtn && main) {
          const cands = Array.from(main.querySelectorAll('button,input')).filter(x => x.getClientRects().length);
          bottomBtn = cands[cands.length - 1] || null;
        }
        let reach = null;
        if (main && bottomBtn) {
          main.scrollTop = main.scrollHeight;
          const br = bottomBtn.getBoundingClientRect();
          reach = { top: Math.round(br.top), bottom: Math.round(br.bottom), visible: br.width > 0 && br.top >= 0 && br.bottom <= window.innerHeight + 1 && br.right <= window.innerWidth + 1 };
          main.scrollTop = 0;
        }
        return {
          open, clicked,
          full: rect.left <= 1 && rect.top <= 1 && rect.width >= window.innerWidth - 2 && rect.height >= window.innerHeight - 2,
          headerTop: hr ? Math.round(hr.top) : null,
          firstTop: fr ? Math.round(fr.top) : null,
          mainScroll: main ? { oy: getComputedStyle(main).overflowY, sh: main.scrollHeight, ch: main.clientHeight } : null,
          reach
        };
      }, [ovSel, bottomSel, opened]);
      await page.evaluate(() => {
        if (window.SKLobbyWalk && window.SKLobbyWalk.closeAllDrawers) window.SKLobbyWalk.closeAllDrawers();
        ['set-close-top', 'fb-close-top'].forEach(id => { const b = document.getElementById(id); if (b && b.offsetParent) b.click(); });
      });
      await page.waitForTimeout(80);
    }
    const newErrs = pageErrors.slice(errBefore);
    for (const key of Object.keys(geo)) {
      const g = geo[key];
      const ok = g.open && g.full && g.headerTop >= 0 && g.firstTop >= 0 && g.reach && g.reach.visible;
      assert(ok, '全屏功能页几何', `1280×720 下 ${key} 全屏铺满、无顶部负溢出、底部操作滚动可达`, JSON.stringify(g));
    }
    assert(newErrs.length === 0, '全屏功能页几何', '五页依次开关零 pageerror / console.error', newErrs.join('; '));
  }

  console.log(`\n== 3. 全部 ${allPlayableModes.length} 个可玩模式真实进局烟雾测试 ==`);
  for (const testCase of allPlayableModes) {
    const errBefore = pageErrors.length;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(380);
    await page.evaluate(() => {
      if (window.SKLobbyWalk && window.SKLobbyWalk.closeAllDrawers) window.SKLobbyWalk.closeAllDrawers();
    });
    await page.dispatchEvent(`[data-mode-group="${testCase.grp}"]`, 'click');
    await page.waitForTimeout(80);
    await page.dispatchEvent(`[data-group-panel="${testCase.grp}"] [data-mode="${testCase.mode}"]`, 'click');
    await page.waitForTimeout(100);
    const preLaunchMap = await page.evaluate(() => ({
      map: window.SKMaps.current().id,
      sel: Array.from(document.querySelectorAll('#home-mode [data-mode].sel')).map(x => x.getAttribute('data-mode') + '@' + x.getAttribute('data-map')).join(',')
    }));
    await page.click('#home-go');
    await page.waitForTimeout(600);

    const launched = await page.evaluate(() => {
      const home = document.getElementById('home');
      const g = window.SKV3 && window.SKV3._t && window.SKV3._t.G ? window.SKV3._t.G() : null;
      const canvas = document.querySelector('canvas');
      return {
        homeHidden: home ? (home.classList.contains('hide') || getComputedStyle(home).display === 'none') : true,
        hasG: !!g,
        hasCanvas: !!(canvas && canvas.width > 0 && canvas.height > 0),
        agents: g && g.agents ? g.agents.length : 0,
        airlockLit: !!(g && g.lit && g.lit.airlock),
        map: window.SKMaps.current().id
      };
    });
    await page.screenshot({ path: path.join(SHOT_DIR, `mode_${testCase.grp}_${testCase.mode}.png`) });
    const newErrs = pageErrors.slice(errBefore);
    assert(
      preLaunchMap.map === testCase.expectedMap && launched.map === testCase.expectedMap && launched.hasG && launched.hasCanvas && launched.agents > 0 && newErrs.length === 0,
      '全模式进局',
      `${testCase.name}(${testCase.mode}@${testCase.expectedMap}) 进局渲染正常、地图绑定正确且零报错`,
      newErrs.length ? newErrs.join('; ') : `map=${launched.map} sel=${preLaunchMap.sel} agents=${launched.agents}`
    );
    if (testCase.mode === 'trio') {
      assert(launched.airlockLit, '局内光照', '经典局开局气闸(airlock)默认点亮 (G.lit.airlock=true)');
    }
  }

  console.log('\n== 3b. 局内全屏覆层层级与暂停页布局实测（1280×720 / 1366×768 / 1920×1080） ==');
  {
    const errBefore = pageErrors.length;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(600);
    await page.evaluate(() => { const b = document.getElementById('home-go'); if (b) b.click(); });
    await page.waitForTimeout(1400);
    const pauseRes = [];
    for (const vp of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(220);
      const r = await page.evaluate(() => {
        const G = window.SKV3 && SKV3._t && SKV3._t.G && SKV3._t.G();
        if (!G) return { err: 'no-game' };
        if (!G.paused) SKV3._t.pause();
        const pause = document.getElementById('pause');
        const card = pause ? pause.querySelector('.pause-card') : null;
        const tac = document.getElementById('tac-hud');
        const hint = document.getElementById('pc-hint-bar');
        const z = (el) => { if (!el) return null; const c = getComputedStyle(el); if (c.display === 'none' || c.visibility === 'hidden') return -1; return parseInt(c.zIndex, 10) || 0; };
        const pr = pause ? pause.getBoundingClientRect() : null;
        const cr = card ? card.getBoundingClientRect() : null;
        const w = window.innerWidth, h = window.innerHeight;
        return {
          paused: !!G.paused,
          pauseVisible: !!(pause && !pause.classList.contains('hide') && getComputedStyle(pause).display !== 'none'),
          full: !!(pr && pr.width >= w - 2 && pr.height >= h - 2),
          zPause: z(pause), zTac: z(tac), zHint: z(hint),
          card: cr ? { left: Math.round(cr.left), top: Math.round(cr.top), width: Math.round(cr.width), height: Math.round(cr.height) } : null,
          w, h
        };
      });
      pauseRes.push(vp.width + 'x' + vp.height);
      const card = r.card || { left: 0, width: 0, top: 0, height: 0 };
      const centered = Math.abs((card.left + card.width / 2) - r.w / 2) <= 8;
      const vertOk = card.top >= r.h * 0.14 && (card.top + card.height) <= r.h * 0.86;
      const widthOk = card.width >= r.w * 0.34 && card.width <= r.w * 0.60;
      const ok = !!r.paused && !!r.pauseVisible && !!r.full && r.zPause > r.zTac && r.zPause > r.zHint && centered && vertOk && widthOk;
      assert(ok, '局内暂停覆层', `${vp.width}×${vp.height} 暂停页压过 tac-hud / 按键提示条，内容居中落在终端中央暗屏区`, JSON.stringify(r));
    }
    const jump = await page.evaluate(() => {
      const G = window.SKV3 && SKV3._t && SKV3._t.G && SKV3._t.G();
      const set = document.getElementById('settings');
      const pause = document.getElementById('pause');
      const pset = document.getElementById('p-set');
      if (pset) pset.click();
      const opened = !!(set && !set.classList.contains('hide') && getComputedStyle(set).display !== 'none');
      const zSet = set ? (parseInt(getComputedStyle(set).zIndex, 10) || 0) : 0;
      const sc = document.getElementById('set-close-top'); if (sc) sc.click();
      const closed = !!(set && set.classList.contains('hide'));
      const pauseStill = !!(pause && !pause.classList.contains('hide'));
      if (G && G.paused) SKV3._t.pause();
      const resumed = !!(pause && pause.classList.contains('hide'));
      // 战备背包：层级压过局内常驻 HUD，且高度按 100dvh 满屏
      let bp = null;
      if (G && window.SKBackpackOverlay && SKBackpackOverlay.open) {
        const ok = SKBackpackOverlay.open(G);
        const el = document.getElementById('sk-backpack');
        if (ok && el) {
          const cs = getComputedStyle(el);
          bp = { z: parseInt(cs.zIndex, 10) || 0, h: Math.round(el.getBoundingClientRect().height), winH: window.innerHeight };
          SKBackpackOverlay.close();
        }
      }
      return { opened, zSet, closed, pauseStill, resumed, bp, zTac: (() => { const t = document.getElementById('tac-hud'); return t ? (parseInt(getComputedStyle(t).zIndex, 10) || 0) : 0; })() };
    });
    assert(jump.opened && jump.zSet >= 10010 && jump.closed && jump.pauseStill && jump.resumed,
      '局内暂停覆层', '暂停页点「设置」→ 设置层(>=10010)盖在暂停页之上，关闭后暂停仍在，继续后恢复', JSON.stringify(jump));
    assert(!!(jump.bp && jump.bp.z > jump.zTac && jump.bp.z >= 10005 && Math.abs(jump.bp.h - jump.bp.winH) <= 1),
      '局内覆层层级', '战备背包 100dvh 满屏且层级压过局内常驻 HUD', JSON.stringify(jump.bp));
    await page.setViewportSize({ width: 1280, height: 720 });
    const newErrs = pageErrors.slice(errBefore);
    assert(newErrs.length === 0, '局内覆层层级', '暂停/设置/背包开关全流程零 pageerror', newErrs.join('; '));
  }

  if (!SKIP_TASKS) {
    console.log('\n== 4. 全量 26 个任务 + 电闸实拍与几何/逻辑审计 ==');
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(450);

    const labels = await page.evaluate(() => Object.keys(window.SKMiniGame.data.tasks));
    for (let i = 0; i < labels.length; i++) {
      const lbl = labels[i];
      const errBefore = pageErrors.length;
      const meta = await page.evaluate((label) => {
        const task = SKMiniGame.data.tasks[label];
        const plate = SKPlates.forLabel(label);
        SKMiniGame.open('task', { label, title: label, tier: 'normal', fallback: 60 });
        return { verb: task.verb, plateId: plate ? plate.id : null, size: plate ? plate.size : null };
      }, lbl);

      await page.waitForTimeout(240);

      const dom = await page.evaluate(() => {
        const mg = document.getElementById('mg');
        const wrap = mg && mg.querySelector('.plate-wrap');
        const svg = mg && mg.querySelector('.plate-svg');
        const imgEl = mg && mg.querySelector('defs image');
        let natW = 0, natH = 0, broken = false;
        if (imgEl) {
          const im = new Image();
          im.src = imgEl.getAttribute('href') || '';
          natW = im.naturalWidth;
          natH = im.naturalHeight;
          broken = im.complete && im.naturalWidth === 0;
        }
        const spots = Array.from(mg.querySelectorAll('.pspot')).map(s => {
          const r = s.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height };
        });
        const nanAttrs = [];
        if (svg) {
          svg.querySelectorAll('*').forEach(el => {
            for (const a of el.attributes) {
              if (String(a.value).includes('NaN') || String(a.value).includes('undefined')) {
                nanAttrs.push(`${el.tagName}.${a.name}=${a.value}`);
              }
            }
          });
        }
        return {
          hasWrap: !!wrap,
          fallback: !wrap && !!mg.querySelector('.grid'),
          natW, natH, broken, spots, nanAttrs
        };
      });

      const issues = [];
      if (dom.fallback) issues.push('FALLBACK');
      if (dom.broken) issues.push('IMG_BROKEN');
      if (meta.size && dom.natW && (meta.size[0] !== dom.natW || meta.size[1] !== dom.natH)) {
        issues.push(`SIZE_MISMATCH(${meta.size.join('x')}!=${dom.natW}x${dom.natH})`);
      }
      if (dom.nanAttrs.length) issues.push('NAN_ATTR');
      const oob = dom.spots.filter(s => s.x < -2 || s.y < -2 || s.x + s.w > 1282 || s.y + s.h > 722).length;
      if (oob) issues.push(`OOB(${oob})`);

      let overlapPairs = 0;
      for (let a = 0; a < dom.spots.length; a++) {
        for (let b = a + 1; b < dom.spots.length; b++) {
          const area = rectOverlapArea(dom.spots[a], dom.spots[b]);
          const minA = Math.min(dom.spots[a].w * dom.spots[a].h, dom.spots[b].w * dom.spots[b].h);
          if (minA > 0 && area / minA > 0.05) overlapPairs++;
        }
      }
      if (overlapPairs) issues.push(`OVERLAP(${overlapPairs})`);

      const newErrs = pageErrors.slice(errBefore);
      if (newErrs.length) issues.push('JS_ERR:' + newErrs[0]);

      const fname = `task_${String(i + 1).padStart(2, '0')}_${meta.plateId}_${meta.verb}.png`;
      await page.screenshot({ path: path.join(SHOT_DIR, fname) });

      assert(issues.length === 0, '任务审计', `${lbl} [${meta.plateId}/${meta.verb}]`, issues.join(', '));
      await page.evaluate(() => SKMiniGame.close());
    }

    // 电闸小游戏检查
    const bErr = pageErrors.length;
    await page.evaluate(() => SKMiniGame.open('breaker', { title: '配电室电闸', tier: 'normal', fallback: 60 }));
    await page.waitForTimeout(240);
    const breakerOk = await page.evaluate(() => !!document.querySelector('#mg .lever-stage'));
    await page.screenshot({ path: path.join(SHOT_DIR, 'task_27_breaker_lever.png') });
    await page.evaluate(() => SKMiniGame.close());
    assert(breakerOk && pageErrors.length === bErr, '任务审计', '配电室电闸 [breaker/lever]');
  }

  await browser.close();

  if (!SKIP_PLATE) {
    console.log('\n== 5. 板数据快照校验 (plate:check) + Map2 热点零切割门禁 (check:zones) ==');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'plate', 'validate.cjs')], { encoding: 'utf8' });
    const errLine = (r.stdout + '\n' + r.stderr).split(/\r?\n/).find(l => l.includes('[plate:check]')) || '';
    assert(r.status === 0, '快照校验', 'npm run plate:check 通过', errLine.trim());
    const z = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'check-hotspot-zones.cjs')], { encoding: 'utf8' });
    const zLine = (z.stdout + '\n' + z.stderr).split(/\r?\n/).find(l => l.includes('[PASS]') || l.includes('[FAIL]')) || '';
    assert(z.status === 0, '热点零切割', 'Map2 六大热点 zone 与同舱 cover 零切割', zLine.trim());
  }

  const passed = checks.filter(c => c.ok).length;
  const failed = checks.filter(c => !c.ok).length;
  const elapsed = ((Date.now() - tStart) / 1000).toFixed(1);

  const md = [
    `# 新返航录 · 全自动 UI & 全模式 & 全任务端到端实测报告`,
    ``,
    `- 生成时间：${new Date().toISOString()}`,
    `- 耗时：${elapsed}s`,
    `- 结果：**${passed} 通过 / ${failed} 失败**`,
    `- 截图目录：\`tests/screenshots/ui-audit/\``,
    ``,
    `## 失败项汇总`,
    ...(failed === 0
      ? ['- 全部通过，无失败项。']
      : checks.filter(c => !c.ok).map(c => `- [FAIL] (${c.category}) ${c.msg}${c.detail ? ` — ${c.detail}` : ''}`)),
    ``,
    `## 全量检查明细`,
    ...checks.map(c => `- [${c.ok ? 'PASS' : 'FAIL'}] (${c.category}) ${c.msg}${c.detail ? ` — ${c.detail}` : ''}`)
  ].join('\n');

  fs.writeFileSync(REPORT_PATH, md, 'utf8');
  console.log(`\n== 完成：${passed} 通过 / ${failed} 失败（耗时 ${elapsed}s）==`);
  console.log(`报告已写入：${REPORT_PATH}`);
  process.exit(failed > 0 ? 1 : 0);
})();

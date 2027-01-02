#!/usr/bin/env node
/* =============================================================
 * Map 2 热点几何零切割门禁（2027-01-02 新增）
 * -------------------------------------------------------------
 * 规则：遍历 map2.modeAnchors.control.zones 全部 poly，对同舱室每个 cover
 *       （poly 掩体取其顶点，矩形掩体取四角）校验：
 *         1) 顶点落在 zone 内的数量必须 inCnt === 0 或 inCnt === 全部（禁止部分包含）；
 *         2) cover 任意一条边不得与 zone 边界相交（禁止边界切割掩体）。
 * 用法：node tests/check-hotspot-zones.cjs   （零浏览器依赖，纯 Node vm）
 * ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ctx = { console, Math, JSON, Object, Array, Date, isFinite, parseFloat, parseInt };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/data/maps/map2.js'), 'utf8'), ctx, { filename: 'map2.js' });
const map2 = (ctx._SKMapDefs || []).find(m => m && m.id === 'map2');
if (!map2) { console.error('[zones] map2 定义缺失'); process.exit(1); }
const zones = map2.modeAnchors && map2.modeAnchors.control && map2.modeAnchors.control.zones;
if (!zones || !Object.keys(zones).length) { console.error('[zones] control.zones 缺失'); process.exit(1); }

function inPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function orient(a, b, c) {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return Math.abs(v) < 1e-9 ? 0 : (v > 0 ? 1 : 2);
}
function onSeg(a, b, p) {
  return Math.min(a[0], b[0]) - 1e-9 <= p[0] && p[0] <= Math.max(a[0], b[0]) + 1e-9 &&
         Math.min(a[1], b[1]) - 1e-9 <= p[1] && p[1] <= Math.max(a[1], b[1]) + 1e-9;
}
function segIntersect(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSeg(a, b, c)) return true;
  if (o2 === 0 && onSeg(a, b, d)) return true;
  if (o3 === 0 && onSeg(c, d, a)) return true;
  if (o4 === 0 && onSeg(c, d, b)) return true;
  return false;
}
function edges(poly) {
  const e = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) e.push([poly[j], poly[i]]);
  return e;
}
function coverPoly(c) {
  if (c.poly && c.poly.length >= 3) return c.poly;
  return [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]];
}
function areaOf(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2;
}

let fails = 0;
const lines = [];
for (const rid of Object.keys(zones).sort()) {
  const z = zones[rid] || {};
  const poly = Array.isArray(z.poly) && z.poly.length >= 3
    ? z.poly
    : (Array.isArray(z.rect) ? [[z.rect[0], z.rect[1]], [z.rect[0] + z.rect[2], z.rect[1]], [z.rect[0] + z.rect[2], z.rect[1] + z.rect[3]], [z.rect[0], z.rect[1] + z.rect[3]]] : null);
  if (!poly) { lines.push(`[FAIL] ${rid}: 缺少 poly/rect`); fails++; continue; }
  const zEdges = edges(poly);
  const covers = (map2.cover || []).filter(c => c.room === rid);
  let cut = 0;
  for (const c of covers) {
    const cp = coverPoly(c);
    let inCnt = 0;
    for (const p of cp) if (inPoly(p[0], p[1], poly)) inCnt++;
    let edgeHit = 0;
    for (const ce of edges(cp)) {
      let hit = false;
      for (const ze of zEdges) if (segIntersect(ce[0], ce[1], ze[0], ze[1])) { hit = true; break; }
      if (hit) { edgeHit++; break; }
    }
    if (!((inCnt === 0 || inCnt === cp.length) && edgeHit === 0)) {
      cut++;
      lines.push(`  [CUT] ${rid}: ${c.label || c.kind}[${c.tier}] inCnt=${inCnt}/${cp.length} edgeHit=${edgeHit}`);
    }
  }
  lines.push(`${rid}: area=${areaOf(poly).toFixed(1)}m² covers=${covers.length} cut=${cut}`);
  if (cut) fails++;
}
console.log(lines.join('\n'));
if (fails) { console.log(`[FAIL] ${fails} 个热点存在掩体切割`); process.exit(1); }
console.log('[PASS] 全部热点 zone 与同舱 cover 零切割');

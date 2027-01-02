/* =============================================================
 * SKCorridorCover · 全方向 OBB 走廊随机掩体系统（返航录V4）
 * -------------------------------------------------------------
 * 职责：   每局开始时按走廊长度分级随机生成严格垂直于走廊中心线的
 *          定向矩形（OBB）掩体墙，覆盖横向、竖向及斜向走廊（c2 45°、
 *          c11 123.7°）：
 *          · 短走廊 (len <= 8)：c10 = 0；c1/c4/c5 = 0–1；
 *          · 中走廊 (8 < len <= 15)：1–2；
 *          · 长走廊 (len > 15)：2–3；每条走廊严格 <= 3 堵；
 *          · 门端偏密分布：两端留 >= 1.6 米门框净空，靠近门端更密集；
 *          · 一端锚固在走廊侧壁，伸出宽度 <= 0.46 * corrW（绝不超 1/2 走廊宽），
 *            左右侧壁交替伸出，保证 >= 54% 净通行宽度，永不堵门或卡死；
 *          · 纯 Canvas 2D 绘制，按 orient（h/v/d1/d2）匹配独立方向贴图，
 *            绝不对独立视角图做 90° 硬旋转，彻底移除黑框垫底，
 *            100% file:// 安全，零 getImageData。
 * 依赖：   无（传入 M / SKMapData 即可）。
 * 对外：   window.SKCorridorCover = {
 *            generate, getWalls, clear, draw, getSeed,
 *            pointInWall, pushOutCircle, segHitsWall, anySegHits,
 *            nearestWall, getCorners
 *          }
 * ============================================================= */
(function (global) {
  'use strict';

  var _walls = [];
  /* 空间哈希网格（业界空间索引方案）：把静态走廊掩体按 AABB 分桶到 4×4 米网格，
     点碰撞/线段碰撞/推出只需检查查询包围盒覆盖的桶内候选，结果与遍历全表完全一致。 */
  var SP_CELL = 4.0;
  var _spGrid = null, _spWallsRef = null, _spWallsLen = -1, _qMark = new Int32Array(0), _spStamp = 1;
  var _qList = new Int32Array(0), _qCount = 0;
  function _obbAABB(w) {
    if (!w) return null;
    if (typeof w.cx === 'number' && typeof w.hx === 'number' && typeof w.cos === 'number') {
      var ex = Math.abs(w.cos) * w.hx + Math.abs(w.sin) * w.hy;
      var ey = Math.abs(w.sin) * w.hx + Math.abs(w.cos) * w.hy;
      return [w.cx - ex, w.cy - ey, w.cx + ex, w.cy + ey];
    }
    if (typeof w.x === 'number' && typeof w.w === 'number') return [w.x, w.y, w.x + w.w, w.y + w.h];
    return null;
  }
  function _spEnsure() {
    if (_spGrid && _spWallsRef === _walls && _spWallsLen === _walls.length) return;
    _spWallsRef = _walls; _spWallsLen = _walls.length;
    _spGrid = new Map();
    if (_qMark.length !== _walls.length) { _qMark = new Int32Array(_walls.length); _qList = new Int32Array(_walls.length); }
    for (var i = 0; i < _walls.length; i++) {
      var b = _obbAABB(_walls[i]);
      if (!b) continue;
      var gx0 = Math.floor(b[0] / SP_CELL), gx1 = Math.floor(b[2] / SP_CELL);
      var gy0 = Math.floor(b[1] / SP_CELL), gy1 = Math.floor(b[3] / SP_CELL);
      for (var gy = gy0; gy <= gy1; gy++) {
        for (var gx = gx0; gx <= gx1; gx++) {
          var key = gx * 100003 + gy;
          var list = _spGrid.get(key);
          if (!list) { list = []; _spGrid.set(key, list); }
          list.push(i);
        }
      }
    }
  }
  function _spMarkBox(minX, minY, maxX, maxY) {
    _spEnsure();
    _qCount = 0;
    _spStamp++;
    if (_spStamp >= 2000000000) { _qMark.fill(0); _spStamp = 1; }
    var st = _spStamp;
    var gx0 = Math.floor(minX / SP_CELL), gx1 = Math.floor(maxX / SP_CELL);
    var gy0 = Math.floor(minY / SP_CELL), gy1 = Math.floor(maxY / SP_CELL);
    for (var gy = gy0; gy <= gy1; gy++) {
      for (var gx = gx0; gx <= gx1; gx++) {
        var list = _spGrid.get(gx * 100003 + gy);
        if (!list) continue;
        for (var k = 0; k < list.length; k++) {
          var wi = list[k];
          if (_qMark[wi] !== st) { _qMark[wi] = st; _qList[_qCount++] = wi; }
        }
      }
    }
    /* 候选下标按原数组升序排列（插入排序，小候选集零分配），保证 pushOutAll 顺序敏感结算与全量遍历逐位一致 */
    for (var a = 1; a < _qCount; a++) {
      var v = _qList[a], b = a - 1;
      while (b >= 0 && _qList[b] > v) { _qList[b + 1] = _qList[b]; b--; }
      _qList[b + 1] = v;
    }
    return st;
  }
  function pointBlocked(px, py, pad) {
    if (!_walls.length) return false;
    var p = pad || 0;
    _spMarkBox(px - p, py - p, px + p, py + p);
    for (var k = 0; k < _qCount; k++) {
      if (pointInWall(_walls[_qList[k]], px, py, p)) return true;
    }
    return false;
  }
  function pushOutAll(px, py, r) {
    var rad = r || 0, x = px, y = py, hitAny = false;
    if (!_walls.length) return { hit: false, x: x, y: y };
    _spMarkBox(px - rad, py - rad, px + rad, py + rad);
    for (var k = 0; k < _qCount; k++) {
      var res = pushOutCircle(_walls[_qList[k]], x, y, rad);
      if (res && res.hit) { x = res.x; y = res.y; hitAny = true; }
    }
    return { hit: hitAny, x: x, y: y };
  }
  var _lastSeed = 0;

  /* Mulberry32 确定性 PRNG */
  function makeRng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function corridorLength(c) {
    var total = 0;
    var pts = c && c.pts ? c.pts : [];
    for (var i = 0; i < pts.length - 1; i++) {
      total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    }
    return total;
  }

  function round3(v) {
    return Math.round(v * 1000) / 1000;
  }

  /* 挑选每条走廊可放置掩体的主干线段（含两端门距信息） */
  function pickHostSegment(c) {
    var pts = c.pts;
    if (!pts || pts.length < 2) return null;
    if (pts.length === 2) {
      var dx = pts[1][0] - pts[0][0];
      var dy = pts[1][1] - pts[0][1];
      var len = Math.hypot(dx, dy);
      return {
        ax: pts[0][0], ay: pts[0][1],
        bx: pts[1][0], by: pts[1][1],
        dx: dx, dy: dy, len: len,
        startDoorDist: 0,
        endDoorDist: 0,
        axisAligned: (Math.abs(dx) < 1e-4 || Math.abs(dy) < 1e-4)
      };
    }
    /* 折线走廊（如 c2 / c11）：取最长直线段，同时记录两端到门框的已有距离 */
    var bestIdx = 0;
    var bestLen = -1;
    var segLens = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      segLens.push(l);
      if (l > bestLen) {
        bestLen = l;
        bestIdx = i;
      }
    }
    var before = 0;
    for (var j = 0; j < bestIdx; j++) before += segLens[j];
    var after = 0;
    for (var k = bestIdx + 1; k < segLens.length; k++) after += segLens[k];
    var a = pts[bestIdx];
    var b = pts[bestIdx + 1];
    var sdx = b[0] - a[0];
    var sdy = b[1] - a[1];
    return {
      ax: a[0], ay: a[1],
      bx: b[0], by: b[1],
      dx: sdx, dy: sdy, len: bestLen,
      startDoorDist: before,
      endDoorDist: after,
      axisAligned: (Math.abs(sdx) < 1e-4 || Math.abs(sdy) < 1e-4)
    };
  }

  /* 门端偏密分布：在 [minD, maxD] 区间内采样 count 个中心位置，
     使掩体更偏向两端的门框附近（同时保证距门 >= 1.6 米净空与彼此间距 >= minGap） */
  function sampleBiasedDistances(count, minD, maxD, minGap, rng) {
    var span = maxD - minD;
    if (count <= 0 || span < 0) return [];
    if (count === 1) {
      var nearStart = rng() < 0.5;
      var u1 = nearStart ? (rng() * 0.30) : (0.70 + rng() * 0.30);
      return [minD + span * u1];
    }
    if (count === 2) {
      if (span < minGap) {
        return [minD + span * 0.5];
      }
      var dA = minD + span * (0.02 + rng() * 0.26);
      var dB = minD + span * (0.72 + rng() * 0.26);
      if (dB - dA < minGap) {
        dA = minD;
        dB = maxD;
      }
      return [dA, dB];
    }
    if (span < minGap * 2) {
      return sampleBiasedDistances(2, minD, maxD, minGap, rng);
    }
    var p0 = minD + span * (0.02 + rng() * 0.18);
    var p2 = minD + span * (0.80 + rng() * 0.18);
    var biasFirst = rng() < 0.5;
    var loMid = Math.max(p0 + minGap, minD + span * (biasFirst ? 0.26 : 0.54));
    var hiMid = Math.min(p2 - minGap, minD + span * (biasFirst ? 0.46 : 0.74));
    var p1;
    if (hiMid >= loMid) {
      p1 = loMid + rng() * (hiMid - loMid);
    } else {
      p1 = (p0 + p2) * 0.5;
    }
    if (p1 - p0 < minGap || p2 - p1 < minGap) {
      return [p0, p2];
    }
    return [p0, p1, p2];
  }

  /* 计算规范化走廊法线、掩体主轴弧度 normalAng 与贴图方向 orient */
  function computeNormalFrame(ux, uy) {
    var nx, ny, normalAng, orient;
    if (Math.abs(ux) < 1e-4) {
      /* 竖向走廊 -> 横置掩体（normal 沿 +X） */
      nx = 1;
      ny = 0;
      normalAng = 0;
      orient = 'h';
    } else if (Math.abs(uy) < 1e-4) {
      /* 横向走廊 -> 纵置掩体（normal 沿 +Y） */
      nx = 0;
      ny = 1;
      normalAng = Math.PI * 0.5;
      orient = 'v';
    } else {
      /* 斜向走廊：取 (uy, -ux) 并规范到 nx >= 0，使 normalAng 落在 (-pi/2, +pi/2]
         · c2 (45°, ux=+0.707, uy=+0.707) -> nx=+0.707, ny=-0.707, normalAng=-45° -> 'd1'
         · c11 (123.7°, ux=-0.555, uy=+0.832) -> nx=+0.832, ny=+0.555, normalAng=+33.7° -> 'd2' */
      nx = uy;
      ny = -ux;
      if (nx < 0 || (Math.abs(nx) < 1e-9 && ny < 0)) {
        nx = -nx;
        ny = -ny;
      }
      var nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen;
      ny /= nLen;
      normalAng = Math.atan2(ny, nx);
      orient = normalAng < 0 ? 'd1' : 'd2';
    }
    return {
      nx: nx,
      ny: ny,
      normalAng: normalAng,
      cos: Math.cos(normalAng),
      sin: Math.sin(normalAng),
      orient: orient
    };
  }

  function generate(M, seed) {
    var mapData = M || global.SKMapData;
    if (!mapData || !Array.isArray(mapData.corridors)) {
      _walls = [];
      return _walls;
    }
    var actualSeed = (seed != null && isFinite(seed))
      ? (seed >>> 0)
      : (((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0x100000000)) >>> 0);
    _lastSeed = actualSeed;
    var rng = makeRng(actualSeed);

    var fallbackW = (mapData.scale && mapData.scale.corridor_w) || 3.2;
    var DOOR_CLEARANCE = 1.6;
    var out = [];

    for (var ci = 0; ci < mapData.corridors.length; ci++) {
      var c = mapData.corridors[ci];
      var corrW = (typeof c.w === 'number' && c.w > 0) ? c.w : fallbackW;
      var hw = corrW * 0.5;
      var totalLen = corridorLength(c);

      /* 按长度分级决定数量（严格 <= 3） */
      /* 短走廊（<=4.5m，含原硬编码 c10）不生成掩体：统一按长度分级，不再硬编码 Map 1 走廊 ID */
      var count = 0;
      if (totalLen <= 4.5) {
        count = 0;
      } else if (totalLen <= 8.0) {
        count = rng() < 0.55 ? 1 : 0;
      } else if (totalLen <= 15.0) {
        count = rng() < 0.45 ? 1 : 2;
      } else {
        count = rng() < 0.45 ? 2 : 3;
      }
      if (count > 3) count = 3;
      if (count <= 0) continue;

      var seg = pickHostSegment(c);
      if (!seg || seg.len < 2.2) continue;

      var ux = seg.dx / seg.len;
      var uy = seg.dy / seg.len;
      var frame = computeNormalFrame(ux, uy);
      var horiz = Math.abs(ux) >= Math.abs(uy);
      var corrAng = Math.atan2(uy, ux);

      var maxProtrude = corrW * 0.46; /* 严格 <= 0.46 * corrW（绝不超 1/2 走廊宽） */
      var thicknessMax = 0.95;

      /* 起止安全边距：确保距两扇门框至少 1.6 米，且折线走廊避开折角 */
      var cornerPad = seg.axisAligned ? 0 : 1.05;
      var startNeed = Math.max(0, DOOR_CLEARANCE - seg.startDoorDist) + cornerPad + thicknessMax * 0.5;
      var endNeed = Math.max(0, DOOR_CLEARANCE - seg.endDoorDist) + cornerPad + thicknessMax * 0.5;
      var minD = startNeed;
      var maxD = seg.len - endNeed;
      if (maxD < minD) continue;

      var minGap = seg.axisAligned ? 2.6 : 3.0;
      var positions = sampleBiasedDistances(count, minD, maxD, minGap, rng);
      var startSide = rng() < 0.5 ? -1 : 1;

      for (var wi = 0; wi < positions.length; wi++) {
        var dist = positions[wi];
        var wallSide = (wi % 2 === 0) ? startSide : -startSide;
        var spriteIdx = 1 + Math.floor(rng() * 3);
        var thick = round3(0.75 + rng() * 0.20); /* 0.75 - 0.95 */
        var protrude = round3(Math.min(maxProtrude, corrW * (0.37 + rng() * 0.085)));

        var hx = protrude * 0.5; /* 沿走廊法线 normalAng 的半长 */
        var hy = thick * 0.5;    /* 沿走廊切线方向的半厚 */

        /* 掩体一端紧贴新走廊视觉内壁亮边（内收 0.12 米，绝不外溢也不悬空），向走廊内伸出 protrude = 2 * hx */
        var baseX = seg.ax + ux * dist;
        var baseY = seg.ay + uy * dist;
        var offset = Math.max(0, hw - 0.12 - hx);
        var cx = baseX + frame.cos * wallSide * offset;
        var cy = baseY + frame.sin * wallSide * offset;

        /* 由 OBB 四角精确计算紧致外接 AABB */
        var ex = Math.abs(frame.cos) * hx + Math.abs(frame.sin) * hy;
        var ey = Math.abs(frame.sin) * hx + Math.abs(frame.cos) * hy;

        out.push({
          /* OBB 核心字段 */
          cx: round3(cx),
          cy: round3(cy),
          hx: round3(hx),
          hy: round3(hy),
          normalAng: frame.normalAng,
          cos: frame.cos,
          sin: frame.sin,
          orient: frame.orient,
          /* 紧致外接 AABB 字段（供粗筛与旧逻辑兼容） */
          x: round3(cx - ex),
          y: round3(cy - ey),
          w: round3(ex * 2),
          h: round3(ey * 2),
          /* 语义与元数据字段 */
          room: 'corr_' + c.id,
          kind: 'corridor_wall',
          mat: 'armor',
          wallSide: wallSide,
          corrId: c.id,
          corrW: corrW,
          spriteIdx: spriteIdx,
          horiz: horiz,
          angle: corrAng
        });
      }
    }

    _walls = out;
    return _walls;
  }

  function getWalls() {
    return _walls;
  }

  function clear() {
    _walls = [];
  }

  function getSeed() {
    return _lastSeed;
  }

  /* ---------------- OBB 几何工具函数 ---------------- */

  function hasOBB(w) {
    return !!(w && typeof w.cx === 'number' && typeof w.cy === 'number' &&
      typeof w.hx === 'number' && typeof w.hy === 'number' &&
      typeof w.cos === 'number' && typeof w.sin === 'number');
  }

  /* 获取 OBB 四个世界坐标角点（顺时针，可膨胀 pad） */
  function getCorners(w, pad) {
    var p = pad || 0;
    if (!w) return [];
    if (!hasOBB(w)) {
      var x0 = w.x - p, y0 = w.y - p, x1 = w.x + w.w + p, y1 = w.y + w.h + p;
      return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    }
    var hx = w.hx + p;
    var hy = w.hy + p;
    var c = w.cos;
    var s = w.sin;
    var ux = c * hx, uy = s * hx;
    var vx = -s * hy, vy = c * hy;
    return [
      [w.cx - ux - vx, w.cy - uy - vy],
      [w.cx + ux - vx, w.cy + uy - vy],
      [w.cx + ux + vx, w.cy + uy + vy],
      [w.cx - ux + vx, w.cy - uy + vy]
    ];
  }

  /* 点（带半径 pad）是否在 OBB 内 */
  function pointInWall(w, px, py, pad) {
    if (!w) return false;
    var p = pad || 0;
    if (!hasOBB(w)) {
      return px >= w.x - p && px <= w.x + w.w + p && py >= w.y - p && py <= w.y + w.h + p;
    }
    /* AABB 粗筛 */
    if (typeof w.x === 'number' && typeof w.w === 'number') {
      if (px < w.x - p || px > w.x + w.w + p || py < w.y - p || py > w.y + w.h + p) {
        return false;
      }
    }
    var dx = px - w.cx;
    var dy = py - w.cy;
    var lx = dx * w.cos + dy * w.sin;
    var ly = -dx * w.sin + dy * w.cos;
    return Math.abs(lx) <= w.hx + p && Math.abs(ly) <= w.hy + p;
  }

  /* 将半径 r 的圆形实体沿最短法线推出 OBB，返回 { hit, x, y } */
  function pushOutCircle(w, px, py, r) {
    var rad = r || 0;
    if (!w) return { hit: false, x: px, y: py };
    if (!hasOBB(w)) {
      var cxA = w.x + w.w * 0.5;
      var cyA = w.y + w.h * 0.5;
      w = { cx: cxA, cy: cyA, hx: w.w * 0.5, hy: w.h * 0.5, cos: 1, sin: 0, x: w.x, y: w.y, w: w.w, h: w.h };
    }
    /* AABB 粗筛 */
    if (typeof w.x === 'number' && typeof w.w === 'number') {
      if (px < w.x - rad || px > w.x + w.w + rad || py < w.y - rad || py > w.y + w.h + rad) {
        return { hit: false, x: px, y: py };
      }
    }
    var dx = px - w.cx;
    var dy = py - w.cy;
    var c = w.cos;
    var s = w.sin;
    var lx = dx * c + dy * s;
    var ly = -dx * s + dy * c;

    var clx = lx < -w.hx ? -w.hx : (lx > w.hx ? w.hx : lx);
    var cly = ly < -w.hy ? -w.hy : (ly > w.hy ? w.hy : ly);
    var dlx = lx - clx;
    var dly = ly - cly;
    var dist2 = dlx * dlx + dly * dly;

    if (dist2 > 1e-12) {
      if (dist2 >= rad * rad) return { hit: false, x: px, y: py };
      var dist = Math.sqrt(dist2);
      var push = rad - dist;
      var plx = (dlx / dist) * push;
      var ply = (dly / dist) * push;
      return {
        hit: true,
        x: px + plx * c - ply * s,
        y: py + plx * s + ply * c
      };
    }

    /* 圆心已落入 OBB 内部：沿最短穿透轴推出 */
    var penX = w.hx - Math.abs(lx);
    var penY = w.hy - Math.abs(ly);
    var nlx = lx;
    var nly = ly;
    if (penX < penY) {
      nlx = lx >= 0 ? (w.hx + rad) : -(w.hx + rad);
    } else {
      nly = ly >= 0 ? (w.hy + rad) : -(w.hy + rad);
    }
    return {
      hit: true,
      x: w.cx + nlx * c - nly * s,
      y: w.cy + nlx * s + nly * c
    };
  }

  /* 线段 (x0,y0)-(x1,y1) 是否与 OBB（可膨胀 pad）相交（局部坐标逆旋转 + Slab 算法） */
  function segHitsWall(w, x0, y0, x1, y1, pad) {
    if (!w) return false;
    var p = pad || 0;
    /* AABB 粗筛 */
    if (typeof w.x === 'number' && typeof w.w === 'number') {
      var sMinX = x0 < x1 ? x0 : x1;
      var sMaxX = x0 > x1 ? x0 : x1;
      var sMinY = y0 < y1 ? y0 : y1;
      var sMaxY = y0 > y1 ? y0 : y1;
      if (sMaxX < w.x - p || sMinX > w.x + w.w + p || sMaxY < w.y - p || sMinY > w.y + w.h + p) {
        return false;
      }
    }
    var cx, cy, hx, hy, c, s;
    if (hasOBB(w)) {
      cx = w.cx; cy = w.cy; hx = w.hx + p; hy = w.hy + p; c = w.cos; s = w.sin;
    } else {
      cx = w.x + w.w * 0.5; cy = w.y + w.h * 0.5;
      hx = w.w * 0.5 + p; hy = w.h * 0.5 + p; c = 1; s = 0;
    }

    var rx0 = x0 - cx;
    var ry0 = y0 - cy;
    var ox = rx0 * c + ry0 * s;
    var oy = -rx0 * s + ry0 * c;
    var sdx = x1 - x0;
    var sdy = y1 - y0;
    var dx = sdx * c + sdy * s;
    var dy = -sdx * s + sdy * c;

    var tmin = 0.001;
    var tmax = 0.999;

    if (Math.abs(dx) < 1e-9) {
      if (ox < -hx || ox > hx) return false;
    } else {
      var invX = 1 / dx;
      var tx1 = (-hx - ox) * invX;
      var tx2 = (hx - ox) * invX;
      if (tx1 > tx2) { var tmpX = tx1; tx1 = tx2; tx2 = tmpX; }
      if (tx1 > tmin) tmin = tx1;
      if (tx2 < tmax) tmax = tx2;
      if (tmin > tmax) return false;
    }

    if (Math.abs(dy) < 1e-9) {
      if (oy < -hy || oy > hy) return false;
    } else {
      var invY = 1 / dy;
      var ty1 = (-hy - oy) * invY;
      var ty2 = (hy - oy) * invY;
      if (ty1 > ty2) { var tmpY = ty1; ty1 = ty2; ty2 = tmpY; }
      if (ty1 > tmin) tmin = ty1;
      if (ty2 < tmax) tmax = ty2;
      if (tmin > tmax) return false;
    }

    return tmin <= tmax && tmax > 0.001 && tmin < 0.999;
  }

  /* 快速检测线段是否命中任意走廊 OBB 掩体 */
  function anySegHits(x0, y0, x1, y1, pad) {
    if (!_walls.length) return false;
    var p = pad || 0;
    var minX = (x0 < x1 ? x0 : x1) - p, maxX = (x0 > x1 ? x0 : x1) + p;
    var minY = (y0 < y1 ? y0 : y1) - p, maxY = (y0 > y1 ? y0 : y1) + p;
    _spMarkBox(minX, minY, maxX, maxY);
    for (var k = 0; k < _qCount; k++) {
      if (segHitsWall(_walls[_qList[k]], x0, y0, x1, y1, p)) return true;
    }
    return false;
  }

  /* 返回距离最近的一堵走廊掩体及表面距离、朝向点的法线 */
  function nearestWall(px, py, maxDist) {
    if (!_walls.length) return null;
    var limit = (maxDist != null && isFinite(maxDist)) ? maxDist : Infinity;
    var bestWall = null;
    var bestDist = limit;
    var bestNx = 0;
    var bestNy = 0;

    for (var i = 0; i < _walls.length; i++) {
      var w = _walls[i];
      if (!w) continue;
      var cx, cy, hx, hy, c, s;
      if (hasOBB(w)) {
        cx = w.cx; cy = w.cy; hx = w.hx; hy = w.hy; c = w.cos; s = w.sin;
      } else {
        cx = w.x + w.w * 0.5; cy = w.y + w.h * 0.5;
        hx = w.w * 0.5; hy = w.h * 0.5; c = 1; s = 0;
      }
      var dx = px - cx;
      var dy = py - cy;
      var lx = dx * c + dy * s;
      var ly = -dx * s + dy * c;
      var clx = lx < -hx ? -hx : (lx > hx ? hx : lx);
      var cly = ly < -hy ? -hy : (ly > hy ? hy : ly);
      var dlx = lx - clx;
      var dly = ly - cly;
      var dist = Math.hypot(dlx, dly);
      if (dist <= bestDist) {
        bestDist = dist;
        bestWall = w;
        if (dist > 1e-6) {
          var nlx = dlx / dist;
          var nly = dly / dist;
          bestNx = nlx * c - nly * s;
          bestNy = nlx * s + nly * c;
        } else {
          /* 点在掩体内部：取最近边外法线 */
          var penX = hx - Math.abs(lx);
          var penY = hy - Math.abs(ly);
          if (penX < penY) {
            var sx = lx >= 0 ? 1 : -1;
            bestNx = sx * c;
            bestNy = sx * s;
          } else {
            var sy = ly >= 0 ? 1 : -1;
            bestNx = -sy * s;
            bestNy = sy * c;
          }
        }
      }
    }

    if (!bestWall) return null;
    return { wall: bestWall, dist: bestDist, nx: bestNx, ny: bestNy };
  }

  /* ---------------- 渲染 ---------------- */

  function isImageReady(im) {
    return !!(im && im.complete && im.naturalWidth > 0);
  }

  /* 优先读取同源阻断墙贴图 assets/scene/v4/facility/corr-bulkhead.webp，其次回退方向图 imgs[orient] */
  function resolveBulkheadSprite(imgs, orient) {
    var im = null;
    if (imgs && typeof imgs === 'object') {
      im = imgs.bulkhead || imgs.corr_bulkhead || imgs.corrBulkhead || null;
    }
    if (!isImageReady(im) && global.SKAssets && global.SKAssets.IMG) {
      im = global.SKAssets.IMG.corr_bulkhead || global.SKAssets.IMG.bulkhead || null;
    }
    return isImageReady(im) ? im : null;
  }

  /* 柔和圆角矩形路径（用于地面 AO 投影，避免硬黑框） */
  function traceRoundedRect(ctx, x, y, w, h, r) {
    var rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  /* 1. 柔和地面 AO 接地投影：沿 OBB 底座向南偏东（+0.08*s, +0.20*s）绘制多层柔和低透明暗影（无硬黑框） */
  function drawGroundAO(ctx, cx, cy, w, scale, extrudeH) {
    var pw = w.hx * 2 * scale;
    var ph = w.hy * 2 * scale;
    var ang = w.normalAng || 0;
    var offX = 0.08 * scale;
    var offY = extrudeH + 0.20 * scale;

    /* 外层柔和漫射投影 */
    ctx.save();
    ctx.translate(cx + offX, cy + offY);
    ctx.rotate(ang);
    var padOut = Math.max(2.5, 0.13 * scale);
    traceRoundedRect(ctx, -pw * 0.5 - padOut, -ph * 0.5 - padOut, pw + padOut * 2, ph + padOut * 2, padOut * 1.15);
    ctx.fillStyle = 'rgba(5, 8, 14, 0.14)';
    ctx.fill();

    /* 中层接地半影 */
    var padMid = Math.max(1.2, 0.05 * scale);
    traceRoundedRect(ctx, -pw * 0.5 - padMid, -ph * 0.5 - padMid, pw + padMid * 2, ph + padMid * 2, padMid * 1.2);
    ctx.fillStyle = 'rgba(4, 7, 12, 0.22)';
    ctx.fill();
    ctx.restore();

    /* 紧贴墙脚底部的接触 AO（消除墙体与地板间的悬空感） */
    ctx.save();
    ctx.translate(cx + 0.03 * scale, cy + extrudeH + 0.05 * scale);
    ctx.rotate(ang);
    var padContact = Math.max(0.8, 0.03 * scale);
    traceRoundedRect(ctx, -pw * 0.5 - padContact, -ph * 0.5 - padContact, pw + padContact * 2, ph + padContact * 2, padContact * 1.1);
    ctx.fillStyle = 'rgba(3, 6, 11, 0.30)';
    ctx.fill();
    ctx.restore();
  }

  /* 2. 真实竖立前立面挤出：按 12° 俯视法则，从 OBB 顶面 4 角向下挤出 extrudeH，填充面向屏幕前下方的可见侧壁 */
  function drawExtrudedFrontFaces(ctx, SX, SY, w, scale, extrudeH) {
    var worldCorners = getCorners(w, 0);
    if (worldCorners.length < 4) return;
    var topPts = [];
    for (var i = 0; i < 4; i++) {
      topPts.push([SX(worldCorners[i][0]), SY(worldCorners[i][1])]);
    }

    for (var ei = 0; ei < 4; ei++) {
      var a = topPts[ei];
      var b = topPts[(ei + 1) % 4];
      var dx = b[0] - a[0];
      var dy = b[1] - a[1];
      var edgeLen = Math.hypot(dx, dy);
      if (edgeLen < 0.5) continue;

      /* 屏幕坐标（Y 向下）中顺时针多边形的边外法线为 (dy, -dx)；
         ny = -dx > 0 表示该侧壁面向屏幕下方/前方，在 12° 俯视下可见 */
      var outY = -dx;
      if (outY <= 1e-3) continue;

      var outX = dy;
      var aBotX = a[0], aBotY = a[1] + extrudeH;
      var bBotX = b[0], bBotY = b[1] + extrudeH;
      var midTopX = (a[0] + b[0]) * 0.5;
      var midTopY = (a[1] + b[1]) * 0.5;

      /* 依据侧壁水平朝向微调受光亮度：朝西/正南略冷亮，朝东侧略深暗，拉出斜向转角体积感 */
      var shadeRight = outX > edgeLen * 0.15;
      var grad = ctx.createLinearGradient(midTopX, midTopY, midTopX, midTopY + extrudeH);
      if (shadeRight) {
        grad.addColorStop(0, SKPal.n700);
        grad.addColorStop(0.62, SKPal.n750);
        grad.addColorStop(1, SKPal.n850);
      } else {
        grad.addColorStop(0, SKPal.n700);
        grad.addColorStop(0.58, SKPal.n750);
        grad.addColorStop(1, SKPal.n800);
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(bBotX, bBotY);
      ctx.lineTo(aBotX, aBotY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      /* 侧壁竖向金属加强肋刻线（暗凹槽 + 1px 细冷灰受光棱） */
      var ribCount = Math.max(1, Math.min(5, Math.floor(edgeLen / Math.max(9, 0.36 * scale))));
      if (ribCount >= 1) {
        ctx.lineWidth = 1;
        for (var ri = 1; ri <= ribCount; ri++) {
          var t = ri / (ribCount + 1);
          var rx = a[0] + dx * t;
          var ry = a[1] + dy * t;
          ctx.strokeStyle = 'rgba(8, 11, 16, 0.55)';
          ctx.beginPath();
          ctx.moveTo(rx, ry + 1);
          ctx.lineTo(rx, ry + extrudeH - 1.5);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(130, 150, 174, 0.16)';
          ctx.beginPath();
          ctx.moveTo(rx + 1, ry + 1.5);
          ctx.lineTo(rx + 1, ry + extrudeH - 2);
          ctx.stroke();
        }
      }

      /* 中段水平工艺接缝线 */
      var seamY = extrudeH * 0.52;
      ctx.strokeStyle = 'rgba(10, 14, 20, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1] + seamY);
      ctx.lineTo(b[0], b[1] + seamY);
      ctx.stroke();

      /* 侧壁左右垂直转角暗棱线 */
      ctx.strokeStyle = 'rgba(9, 13, 19, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(aBotX, aBotY);
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(bBotX, bBotY);
      ctx.stroke();

      /* 与走廊地板交界的深色踢脚线暗边 */
      ctx.strokeStyle = 'rgba(6, 9, 14, 0.88)';
      ctx.lineWidth = Math.max(1.6, 0.055 * scale);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(aBotX, aBotY - 0.5);
      ctx.lineTo(bBotX, bBotY - 0.5);
      ctx.stroke();

      /* 顶盖下沿阴角暗线（强调顶盖与竖墙的 90° 折角） */
      ctx.strokeStyle = 'rgba(10, 14, 20, 0.62)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1] + 0.5);
      ctx.lineTo(b[0], b[1] + 0.5);
      ctx.stroke();

      ctx.restore();
    }
  }

  /* 3. 立体顶盖装甲面：与物理 OBB 对齐，绘制 corr-bulkhead.webp + 冷暗压暗膜 + 顶缘冷灰受光高光边 */
  function drawTopCap(ctx, cx, cy, w, scale, im) {
    var pw = w.hx * 2 * scale;
    var ph = w.hy * 2 * scale;
    var x0 = -pw * 0.5;
    var y0 = -ph * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(w.normalAng || 0);
    if (w.wallSide > 0) {
      /* 让左端液压锚固法兰始终紧贴走廊侧壁 */
      ctx.scale(-1, 1);
    }

    if (im) {
      ctx.drawImage(im, x0, y0, pw, ph);
      /* 从靠墙锚固侧（x0）到走廊中线（x0 + pw）的柔和压暗渐变，融入走廊受光梯度 */
      var topGrad = ctx.createLinearGradient(x0, 0, x0 + pw, 0);
      topGrad.addColorStop(0, 'rgba(18, 26, 36, 0.30)');
      topGrad.addColorStop(0.55, 'rgba(18, 26, 36, 0.14)');
      topGrad.addColorStop(1, 'rgba(18, 26, 36, 0.12)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(x0, y0, pw, ph);
    } else {
      /* 贴图未加载完成时的优雅回退：低饱和冷钢灰装甲顶盖 */
      ctx.fillStyle = SKPal.n600;
      ctx.fillRect(x0, y0, pw, ph);

      var bevel = Math.max(1.8, Math.min(pw, ph) * 0.22);
      ctx.fillStyle = SKPal.n500;
      ctx.fillRect(x0 + 1, y0 + 1, Math.max(0, pw - 2), bevel);

      ctx.fillStyle = SKPal.n700;
      ctx.fillRect(x0 + 1, y0 + ph - bevel, Math.max(0, pw - 2), bevel);

      ctx.strokeStyle = 'rgba(20, 26, 34, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0 + pw * 0.5, y0 + 2);
      ctx.lineTo(x0 + pw * 0.5, y0 + ph - 2);
      ctx.stroke();

      /* 左端液压锚固法兰 */
      ctx.fillStyle = 'rgba(104, 120, 138, 0.65)';
      ctx.fillRect(x0 + 1, y0 + 1, Math.max(2.5, pw * 0.12), Math.max(0, ph - 2));

      /* 四角冷钢铆钉 */
      var r = Math.max(1.1, Math.min(pw, ph) * 0.065);
      var inset = Math.max(2.8, r * 2.3);
      if (pw > inset * 2.5 && ph > inset * 2.5) {
        ctx.fillStyle = SKPal.n350;
        var corners = [
          [x0 + inset, y0 + inset],
          [x0 + pw - inset, y0 + inset],
          [x0 + inset, y0 + ph - inset],
          [x0 + pw - inset, y0 + ph - inset]
        ];
        for (var i = 0; i < corners.length; i++) {
          ctx.beginPath();
          ctx.arc(corners[i][0], corners[i][1], r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    /* 顶缘冷灰受光高光边 + 极细冷钢轮廓收口 */
    ctx.strokeStyle = 'rgba(166, 186, 208, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0 + 0.5, y0 + 0.5);
    ctx.lineTo(x0 + pw - 0.5, y0 + 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(14, 19, 27, 0.58)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, Math.max(0, pw - 1), Math.max(0, ph - 1));

    ctx.restore();
  }

  /* 渲染走廊阻断墙：12° 俯角真 2.5D 立体挤出（地面 AO 接地投影 + 竖立前立面侧壁 + 冷暗融合顶盖），
     物理 OBB 碰撞箱与视觉底座 100% 重合 */
  function draw(ctx, SX, SY, s, imgs) {
    if (!ctx || !_walls.length) return;
    var scale = s || 1;
    var extrudeH = Math.max(5, 0.36 * scale);
    var W = global.innerWidth || 1280, H = global.innerHeight || 720;

    for (var i = 0; i < _walls.length; i++) {
      var w = _walls[i];
      var cx = SX(w.cx);
      var cy = SY(w.cy);
      /* 视口外掩体整件剔除（屏幕外不产生任何像素，画面零差异） */
      var bRad = (typeof w.hx === 'number' && typeof w.hy === 'number')
        ? Math.hypot(w.hx, w.hy) * 2 * scale + extrudeH + 14
        : (Math.max(w.w || 1, w.h || 1) * scale + extrudeH + 14);
      if (cx + bRad < 0 || cx - bRad > W || cy + bRad < 0 || cy - bRad > H) continue;
      var im = resolveBulkheadSprite(imgs, w.orient);

      /* 1. 柔和地面 AO 接地投影 */
      drawGroundAO(ctx, cx, cy, w, scale, extrudeH);
      /* 2. 真实竖立前立面挤出 */
      drawExtrudedFrontFaces(ctx, SX, SY, w, scale, extrudeH);
      /* 3. 立体顶盖装甲面 */
      drawTopCap(ctx, cx, cy, w, scale, im);
    }
  }

  global.SKCorridorCover = Object.freeze({
    generate: generate,
    pointBlocked: pointBlocked,
    pushOutAll: pushOutAll,
    getWalls: getWalls,
    clear: clear,
    draw: draw,
    getSeed: getSeed,
    pointInWall: pointInWall,
    pushOutCircle: pushOutCircle,
    segHitsWall: segHitsWall,
    anySegHits: anySegHits,
    nearestWall: nearestWall,
    getCorners: getCorners
  });
})(typeof window !== 'undefined' ? window : globalThis);

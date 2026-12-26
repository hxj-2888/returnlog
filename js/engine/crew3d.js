/* =============================================================
 * SKCrew3D · 原生 WebGL 实时 3D 宇航员渲染引擎（零依赖 · 100% file:// 可用）
 * -------------------------------------------------------------
 * 特性：
 *   · 真正 3D 三角形网格（头盔 + 反光护目镜 + 护甲胸腔 + 双气瓶背包 + 双肩甲 + 可动四肢）
 *   · 严格匹配飞船底图的 58° 高俯角 3D 相机视角 + 360° 丝滑转向 + 实时摆臂迈腿骨骼动画
 *   · 实时 GLSL 3D 漫反射 + Blinn-Phong 护甲/面罩高光 + 菲涅尔边光 + 真实 3D 地面投影
 *   · 15 套差异化工业宇航服配色（与原 crew-01..15 视觉身份一一对应）
 * ============================================================= */
(function (global) {
  'use strict';

  var SIZE = 160; /* 离屏 WebGL 单角色高精画布尺寸 */
  var canvas = null, gl = null, prog = null, shProg = null;
  var meshBox = null, meshSph = null, meshCyl = null;
  var ready = false;

  /* 15 套工业宇航服配色 [主甲RGB, 强调条RGB, 面罩高光RGB] */
  var PALETTES = [
    [[0.76,0.79,0.84], [0.85,0.28,0.22], [0.22,0.58,0.82]], /* 0: 主角/红条白灰 */
    [[0.30,0.38,0.48], [0.88,0.52,0.20], [0.24,0.62,0.85]], /* 1: 大副林默·深蓝橙 */
    [[0.42,0.46,0.44], [0.82,0.72,0.22], [0.28,0.66,0.72]], /* 2: 检修·灰黄 */
    [[0.26,0.30,0.34], [0.68,0.82,0.24], [0.85,0.58,0.18]], /* 3: 教官陈骁·炭黑荧光绿 */
    [[0.46,0.42,0.38], [0.84,0.46,0.22], [0.24,0.56,0.78]], /* 4: 轮机·棕钢橙 */
    [[0.32,0.38,0.46], [0.32,0.72,0.92], [0.26,0.66,0.88]], /* 5: 值班·冷蓝青 */
    [[0.52,0.48,0.44], [0.28,0.74,0.56], [0.24,0.62,0.74]], /* 6: 生态·青绿 */
    [[0.66,0.70,0.76], [0.26,0.56,0.88], [0.88,0.66,0.24]], /* 7: 远征苏岚·白钢蓝 */
    [[0.34,0.36,0.42], [0.76,0.36,0.32], [0.24,0.58,0.80]], /* 8: 护卫·暗钢红 */
    [[0.48,0.50,0.46], [0.78,0.66,0.34], [0.28,0.60,0.76]], /* 9: 补给·军灰金 */
    [[0.42,0.36,0.48], [0.78,0.38,0.72], [0.26,0.60,0.84]], /* 10: 娱乐·紫灰 */
    [[0.58,0.58,0.62], [0.82,0.30,0.66], [0.26,0.64,0.82]], /* 11: 老周·银灰洋红 */
    [[0.36,0.44,0.42], [0.34,0.82,0.64], [0.24,0.68,0.78]], /* 12: 医疗·青灰 */
    [[0.44,0.42,0.38], [0.88,0.64,0.26], [0.28,0.58,0.78]], /* 13: 仓储·砂岩金 */
    [[0.32,0.36,0.40], [0.58,0.68,0.82], [0.24,0.62,0.84]]  /* 14: 工程·深钢银 */
  ];

  /* ---------------- 3D 几何体生成器（带真实顶点法线） ---------------- */
  function createBoxMesh(gl) {
    var p = [], n = [], idx = [];
    var faces = [
      { n:[0,0,1],  v:[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]] },
      { n:[0,0,-1], v:[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]] },
      { n:[0,1,0],  v:[[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]] },
      { n:[0,-1,0], v:[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]] },
      { n:[1,0,0],  v:[[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]] },
      { n:[-1,0,0], v:[[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]] }
    ];
    faces.forEach(function (f, fi) {
      var base = fi * 4;
      f.v.forEach(function (pt) {
        p.push(pt[0]*0.5, pt[1]*0.5, pt[2]*0.5);
        n.push(f.n[0], f.n[1], f.n[2]);
      });
      idx.push(base, base+1, base+2, base, base+2, base+3);
    });
    return uploadMesh(gl, p, n, idx);
  }

  function createSphereMesh(gl, segU, segV) {
    var p = [], n = [], idx = [];
    for (var y = 0; y <= segV; y++) {
      var v = y / segV * Math.PI;
      var sy = Math.cos(v), sr = Math.sin(v);
      for (var x = 0; x <= segU; x++) {
        var u = x / segU * Math.PI * 2;
        var sx = Math.cos(u) * sr, sz = Math.sin(u) * sr;
        p.push(sx * 0.5, sy * 0.5, sz * 0.5);
        n.push(sx, sy, sz);
      }
    }
    var stride = segU + 1;
    for (var y2 = 0; y2 < segV; y2++) {
      for (var x2 = 0; x2 < segU; x2++) {
        var a = y2 * stride + x2, b = a + stride;
        idx.push(a, b, a+1, b, b+1, a+1);
      }
    }
    return uploadMesh(gl, p, n, idx);
  }

  function createCylMesh(gl, seg) {
    var p = [], n = [], idx = [];
    /* 侧面 */
    for (var i = 0; i <= seg; i++) {
      var a = i / seg * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      p.push(cx*0.5, -0.5, cz*0.5, cx*0.5, 0.5, cz*0.5);
      n.push(cx, 0, cz, cx, 0, cz);
    }
    for (var j = 0; j < seg; j++) {
      var k = j * 2;
      idx.push(k, k+1, k+2, k+1, k+3, k+2);
    }
    /* 顶盖 */
    var topCenter = p.length / 3;
    p.push(0, 0.5, 0); n.push(0, 1, 0);
    for (var t = 0; t <= seg; t++) {
      var at = t / seg * Math.PI * 2;
      p.push(Math.cos(at)*0.5, 0.5, Math.sin(at)*0.5);
      n.push(0, 1, 0);
    }
    for (var t2 = 0; t2 < seg; t2++) idx.push(topCenter, topCenter+1+t2+1, topCenter+1+t2);
    return uploadMesh(gl, p, n, idx);
  }

  function uploadMesh(gl, p, n, idx) {
    var pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW);
    var nb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(n), gl.STATIC_DRAW);
    var ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return { pb: pb, nb: nb, ib: ib, count: idx.length };
  }

  /* ---------------- 轻量 4x4 矩阵数学 ---------------- */
  function m4Identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
  function m4Mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c*4+r] = a[0*4+r]*b[c*4+0] + a[1*4+r]*b[c*4+1] + a[2*4+r]*b[c*4+2] + a[3*4+r]*b[c*4+3];
      }
    }
    return o;
  }
  function m4Trans(x, y, z) {
    var m = m4Identity(); m[12] = x; m[13] = y; m[14] = z; return m;
  }
  function m4Scale(x, y, z) {
    var m = m4Identity(); m[0] = x; m[5] = y; m[10] = z; return m;
  }
  function m4RotX(a) {
    var m = m4Identity(), c = Math.cos(a), s = Math.sin(a);
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m;
  }
  function m4RotY(a) {
    var m = m4Identity(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m;
  }
  function m4RotZ(a) {
    var m = m4Identity(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m;
  }
  function m4Ortho(l, r, b, t, n, f) {
    var m = m4Identity();
    m[0] = 2/(r-l); m[5] = 2/(t-b); m[10] = -2/(f-n);
    m[12] = -(r+l)/(r-l); m[13] = -(t+b)/(t-b); m[14] = -(f+n)/(f-n);
    return m;
  }

  /* ---------------- GLSL 3D PBR 风格着色器 ---------------- */
  var VS_MAIN = [
    'attribute vec3 aPos;',
    'attribute vec3 aNorm;',
    'uniform mat4 uMVP;',
    'uniform mat4 uModel;',
    'varying vec3 vNorm;',
    'varying vec3 vWorldPos;',
    'void main(){',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vWorldPos = wp.xyz;',
    '  vNorm = normalize(mat3(uModel) * aNorm);',
    '  gl_Position = uMVP * wp;',
    '}'
  ].join('\n');

  var FS_MAIN = [
    'precision mediump float;',
    'varying vec3 vNorm;',
    'varying vec3 vWorldPos;',
    'uniform vec3 uColor;',
    'uniform float uSpec;',
    'uniform float uShininess;',
    'uniform vec3 uLightDir;',
    'uniform vec3 uRimColor;',
    'uniform float uDarkFactor;',
    'void main(){',
    '  vec3 N = normalize(vNorm);',
    '  vec3 L = normalize(uLightDir);',
    '  vec3 V = normalize(vec3(0.0, 0.85, 0.52));',
    '  float ndl = max(dot(N, L), 0.0);',
    '  float halfL = dot(N, L) * 0.5 + 0.5;',
    '  /* 高度环境遮蔽：鞋底自然压暗贴地，头顶与肩甲明亮 */',
    '  float ao = clamp(0.46 + vWorldPos.y * 0.34, 0.44, 1.06);',
    '  /* 顶部冷白主光 + 底部深蓝钢板环境反射 */',
    '  vec3 amb = mix(vec3(0.10, 0.14, 0.22), vec3(0.30, 0.36, 0.44), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));',
    '  vec3 diff = uColor * (amb + vec3(0.95, 0.96, 1.0) * (ndl * 0.78 + halfL * 0.22)) * ao;',
    '  /* Blinn-Phong 护甲与护目镜高光 */',
    '  vec3 H = normalize(L + V);',
    '  float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpec;',
    '  /* 菲涅尔 3D 立体轮廓边光 */',
    '  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.42;',
    '  vec3 col = (diff + vec3(0.88, 0.94, 1.0) * spec + uRimColor * fres) * uDarkFactor;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  /* 3D 地面压扁真实投影着色器（直接把 3D 身体网格压扁投到 y=0 地板） */
  var VS_SHADOW = [
    'attribute vec3 aPos;',
    'uniform mat4 uMVP;',
    'uniform mat4 uModel;',
    'uniform vec2 uShadowDir;',
    'varying float vH;',
    'void main(){',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vH = max(0.0, wp.y);',
    '  wp.x += vH * uShadowDir.x;',
    '  wp.z += vH * uShadowDir.y;',
    '  wp.y = 0.005;',
    '  gl_Position = uMVP * wp;',
    '}'
  ].join('\n');

  var FS_SHADOW = [
    'precision mediump float;',
    'varying float vH;',
    'void main(){',
    '  float a = clamp(0.46 - vH * 0.14, 0.08, 0.46);',
    '  gl_FragColor = vec4(0.01, 0.02, 0.05, a);',
    '}'
  ].join('\n');

  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  }
  function linkProgram(gl, vsSrc, fsSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    var pr = gl.createProgram();
    gl.attachShader(pr, vs); gl.attachShader(pr, fs);
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    return pr;
  }

  function initGL() {
    if (ready) return true;
    try {
      canvas = document.createElement('canvas');
      canvas.width = SIZE; canvas.height = SIZE;
      gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: true });
      if (!gl) return false;
      prog = linkProgram(gl, VS_MAIN, FS_MAIN);
      shProg = linkProgram(gl, VS_SHADOW, FS_SHADOW);
      if (!prog || !shProg) return false;

      meshBox = createBoxMesh(gl);
      meshSph = createSphereMesh(gl, 14, 10);
      meshCyl = createCylMesh(gl, 12);

      gl.viewport(0, 0, SIZE, SIZE);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      ready = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 58° 高俯角正交透视矩阵（完全匹配飞船 2.5D 俯视视角） */
  var PROJ = m4Ortho(-1.55, 1.55, -1.25, 1.85, -10, 10);
  var VIEW = m4Mul(m4Trans(0, -0.35, 0), m4RotX(56 * Math.PI / 180));
  var VP = m4Mul(PROJ, VIEW);

  function bindMesh(p, mesh) {
    var locP = gl.getAttribLocation(p, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pb);
    gl.enableVertexAttribArray(locP);
    gl.vertexAttribPointer(locP, 3, gl.FLOAT, false, 0, 0);
    var locN = gl.getAttribLocation(p, 'aNorm');
    if (locN >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nb);
      gl.enableVertexAttribArray(locN);
      gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
  }

  /* 拼装一具完整的 16 部件 3D 宇航员模型列表 */
  function buildParts(yaw, walkPhase, moving, pal) {
    var mainC = pal[0], accC = pal[1], visC = pal[2];
    var darkC = [0.16, 0.19, 0.24];
    var steelC = [0.46, 0.50, 0.56];
    var swing = moving ? Math.sin(walkPhase) * 0.58 : 0;
    var bob = moving ? Math.abs(Math.sin(walkPhase)) * 0.08 : Math.sin(walkPhase * 0.5) * 0.015;
    var root = m4Mul(m4Trans(0, bob, 0), m4RotY(yaw));

    function part(mesh, localM, color, spec, shine) {
      return { mesh: mesh, m: m4Mul(root, localM), color: color, spec: spec, shine: shine };
    }
    function limb(mesh, px, py, pz, rotX, sx, sy, sz, ox, oy, oz, color, spec, shine) {
      var m = m4Mul(m4Trans(px, py, pz), m4Mul(m4RotX(rotX), m4Mul(m4Trans(ox, oy, oz), m4Scale(sx, sy, sz))));
      return part(mesh, m, color, spec, shine);
    }

    var parts = [];
    /* 1. 左右重型磁力靴 + 双腿（走路真实交替前后摆动） */
    parts.push(limb(meshCyl, -0.17, 0.62, 0,  swing, 0.21, 0.56, 0.22, 0, -0.28, 0, mainC, 0.25, 16));
    parts.push(limb(meshCyl,  0.17, 0.62, 0, -swing, 0.21, 0.56, 0.22, 0, -0.28, 0, mainC, 0.25, 16));
    parts.push(limb(meshBox, -0.17, 0.62, 0,  swing, 0.24, 0.16, 0.34, 0, -0.54, 0.05, darkC, 0.45, 22));
    parts.push(limb(meshBox,  0.17, 0.62, 0, -swing, 0.24, 0.16, 0.34, 0, -0.54, 0.05, darkC, 0.45, 22));

    /* 2. 骨盆战术腰带 + 装甲胸腔 + 胸口强调色条 */
    parts.push(part(meshBox, m4Mul(m4Trans(0, 0.68, 0), m4Scale(0.56, 0.20, 0.36)), darkC, 0.35, 18));
    parts.push(part(meshBox, m4Mul(m4Trans(0, 1.06, 0), m4Scale(0.66, 0.60, 0.42)), mainC, 0.42, 24));
    parts.push(part(meshBox, m4Mul(m4Trans(0, 1.12, 0.18), m4Scale(0.52, 0.26, 0.12)), accC, 0.55, 28));

    /* 3. 背部双气瓶生命维持背包（高俯角看背面极具立体感！） */
    parts.push(part(meshBox, m4Mul(m4Trans(0, 1.08, -0.30), m4Scale(0.50, 0.52, 0.24)), darkC, 0.42, 20));
    parts.push(part(meshCyl, m4Mul(m4Trans(-0.13, 1.10, -0.40), m4Scale(0.18, 0.50, 0.18)), steelC, 0.72, 36));
    parts.push(part(meshCyl, m4Mul(m4Trans( 0.13, 1.10, -0.40), m4Scale(0.18, 0.50, 0.18)), steelC, 0.72, 36));

    /* 4. 厚重双肩甲 + 左右摆动手臂 */
    parts.push(part(meshSph, m4Mul(m4Trans(-0.42, 1.28, 0), m4Scale(0.32, 0.28, 0.32)), accC, 0.65, 32));
    parts.push(part(meshSph, m4Mul(m4Trans( 0.42, 1.28, 0), m4Scale(0.32, 0.28, 0.32)), accC, 0.65, 32));
    parts.push(limb(meshCyl, -0.42, 1.22, 0, -swing * 0.85, 0.18, 0.54, 0.18, 0, -0.26, 0, mainC, 0.32, 18));
    parts.push(limb(meshCyl,  0.42, 1.22, 0,  swing * 0.85, 0.18, 0.54, 0.18, 0, -0.26, 0, mainC, 0.32, 18));

    /* 5. 金属颈环 + 3D 宇航头盔 + 曲面高反光玻璃护目镜 */
    parts.push(part(meshCyl, m4Mul(m4Trans(0, 1.40, 0), m4Scale(0.44, 0.12, 0.44)), steelC, 0.78, 42));
    parts.push(part(meshSph, m4Mul(m4Trans(0, 1.66, 0), m4Scale(0.54, 0.54, 0.56)), mainC, 0.60, 32));
    parts.push(part(meshSph, m4Mul(m4Trans(0, 1.67, 0.16), m4Scale(0.42, 0.30, 0.34)), visC, 1.15, 72));
    return parts;
  }

  /* 对外主渲染函数：直接在目标 2D canvas 上画出一个完整的 3D 立体宇航员 + 3D 地面投影 */
  function draw(ctx2d, screenX, screenY, scalePx, yawRad, walkPhase, moving, paletteIdx, opts) {
    if (!initGL()) return false;
    opts = opts || {};
    var pal = PALETTES[((paletteIdx || 0) % PALETTES.length + PALETTES.length) % PALETTES.length];
    var parts = buildParts(yawRad || 0, walkPhase || 0, !!moving, pal);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* Pass 1: 真实 3D 地面压扁投影（不写深度，保证脚底干净） */
    var shDir = opts.shadowDir || [0.42, 0.34];
    gl.useProgram(shProg);
    gl.depthMask(false);
    gl.uniformMatrix4fv(gl.getUniformLocation(shProg, 'uMVP'), false, VP);
    gl.uniform2f(gl.getUniformLocation(shProg, 'uShadowDir'), shDir[0], shDir[1]);
    var uShModel = gl.getUniformLocation(shProg, 'uModel');
    for (var i = 0; i < parts.length; i++) {
      var pt = parts[i];
      bindMesh(shProg, pt.mesh);
      gl.uniformMatrix4fv(uShModel, false, pt.m);
      gl.drawElements(gl.TRIANGLES, pt.mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.depthMask(true);

    /* Pass 2: 3D 实体宇航员（真法线光照 + 护目镜高光 + 菲涅尔边光） */
    gl.useProgram(prog);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uMVP'), false, VP);
    var lDir = opts.lightDir || [-0.42, 0.86, 0.36];
    gl.uniform3f(gl.getUniformLocation(prog, 'uLightDir'), lDir[0], lDir[1], lDir[2]);
    var rim = opts.rimColor || [0.45, 0.78, 0.96];
    gl.uniform3f(gl.getUniformLocation(prog, 'uRimColor'), rim[0], rim[1], rim[2]);
    gl.uniform1f(gl.getUniformLocation(prog, 'uDarkFactor'), opts.darkFactor != null ? opts.darkFactor : 1.0);

    var uModel = gl.getUniformLocation(prog, 'uModel');
    var uColor = gl.getUniformLocation(prog, 'uColor');
    var uSpec = gl.getUniformLocation(prog, 'uSpec');
    var uShine = gl.getUniformLocation(prog, 'uShininess');

    for (var j = 0; j < parts.length; j++) {
      var p2 = parts[j];
      bindMesh(prog, p2.mesh);
      gl.uniformMatrix4fv(uModel, false, p2.m);
      gl.uniform3f(uColor, p2.color[0], p2.color[1], p2.color[2]);
      gl.uniform1f(uSpec, p2.spec);
      gl.uniform1f(uShine, p2.shine);
      gl.drawElements(gl.TRIANGLES, p2.mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    /* 把 WebGL 渲染出的 3D 立体宇航员贴到 2D 飞船舞台 */
    var drawSz = scalePx * 2.55;
    ctx2d.save();
    if (opts.alpha != null) ctx2d.globalAlpha = opts.alpha;
    ctx2d.drawImage(canvas, screenX - drawSz * 0.5, screenY - drawSz * 0.62, drawSz, drawSz);
    ctx2d.restore();
    return true;
  }

  global.SKCrew3D = Object.freeze({
    draw: draw,
    isReady: function () { return initGL(); }
  });
})(window);

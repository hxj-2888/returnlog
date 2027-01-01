/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 空间与资源
 * definedBy : 地图设计构造 / 角色数值 / 渲染几何与配色（域下小类）
 * truth     : js/t2/space.js#SKT2Space
 * verify    : 全量门禁 / tools/map-check.cjs
 * flag      : F  (F=现行事实 / N=规范裁定)
 * note      : 方案 A 第一批＝8 常量；第四批＝几何/数值纯函数与 2 张表；数值与拆分前一致
 * ============================================================== */
/* 空间与资源域 · 运行常量、几何与数值纯函数
   -------------------------------------------------------------
   真源：本文件。第一批（2026-11-04）外提 8 个运行常量；
   第四批（2026-11-04）外提 12 个纯函数与 ROW / PIPE_TINT 两张表。
   函数体与拆分前 js/game.js 逐行一致，仅两处取状态方式改变：
     · 闭包变量 G → 函数开头 const G = global.SKV3._t.G()（用户裁定沿用 _t.G()）
     · 闭包常量 ROW / PIPE_TINT → 本模块内的同名 const
   game.js 保留同名薄委托；ROW 因另有两处使用而保留局部别名引用，
   PIPE_TINT 只被 pipeTint 使用，故 game.js 不再定义（真源唯一）。
   约束：file:// 经典 <script> 直接加载；不引依赖、不读 DOM、不碰定时器与随机流。 */
(function (global) {
  'use strict';

  /* ---- 姿态行 / 管道配色（原 js/game.js 闭包内 const，逐行原样） ---- */
  const ROW={down:0,up:1,left:3,right:4};
  const PIPE_TINT={
    engine:[245,117,51], cam:[61,199,242], armory:[250,184,51], warehouse:[250,199,61],
    transit:[250,204,115], med:[77,209,240], bridge:[242,184,71], ecosys:[87,219,112],
    power:[245,179,41], fun:[224,82,204], airlock:[135,210,245],
  };

  /* ---- 角色 / 任务数值 ---- */
  /* 幽灵维修额度（2026-11-05 用户裁定 2 → 1 分）。
     注意：这只限制**幽灵能贡献多少分**；任务点本身的分值 ghostTaskPts()
     （hard=2 / normal=1）对所有人生效，不随之改变。
     抽成常量是为了让 game.js 的判定、HUD 文案、门禁探针共用一个真源。 */
  const GHOST_TASK_CAP = 1;
  function ghostTaskPts(p){return p&&p.kind==='hard'?2:1;}
  function ghostTaskCap(){return GHOST_TASK_CAP;}
  function ghostTaskAllowed(a,p){
    return !a||!a.ghost||((a.ghostPts||0)+ghostTaskPts(p)<=GHOST_TASK_CAP);
  }
  function botDead(kind){
    const G=global.SKV3._t.G();
    return kind==='secbot'?!!G.secbotDead:!!G.medbotDead;
  }
  function botHp(kind){
    const G=global.SKV3._t.G();
    const sec0=(global.SKSanity&&global.SKSanity.BOT&&global.SKSanity.BOT.secbotHp)||1;
    const med0=(global.SKSanity&&global.SKSanity.BOT&&global.SKSanity.BOT.medbotHp)||1;
    if(!G.botHp)G.botHp={secbot:sec0,medbot:med0};
    if(G.botHp[kind]==null)G.botHp[kind]=kind==='secbot'?sec0:med0;
    return G.botHp[kind];
  }

  /* ---- 地图几何（纯入参计算） ---- */
  /* 走廊顶灯位置：按弧长均布 + **每个内拐点强制一盏**。
     2026-11-12 现场：旧实现对每条走廊固定只放 2 盏（28% / 72%），
     - c6 长 38 米只有一个拐角 → 两灯相距 16.7 米；
     - c11 长 23 米有两个拐角 → 两灯相距 10.1 米；
     而灯光光池半径只有 2.35 米（drawCorridorLights 的 radialGradient），
     所以长走廊中段和**拐角**必然出现死黑块。灯距上限取 4.2 米
     （≈ 2×2.35 再留 0.5 米重叠），拐点单独补灯，保证走廊上任意点都在光池里。
     配电室拉闸后整条走廊全熄，仍由 G.corrLit 控制。 */
  function corridorLampPos(c){
    let total=0; const segs=[];
    for(let i=0;i<c.pts.length-1;i++){
      const a=c.pts[i],b=c.pts[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]);
      segs.push({a,b,L,s:total,ang:Math.atan2(b[1]-a[1],b[0]-a[0])}); total+=L;
    }
    const at=(d)=>{
      for(const s of segs) if(d<=s.s+s.L||s===segs[segs.length-1]){
        const k=s.L?Math.min(1,Math.max(0,(d-s.s)/s.L)):0;
        return [s.a[0]+(s.b[0]-s.a[0])*k,s.a[1]+(s.b[1]-s.a[1])*k,s.ang];
      }
      return [c.pts[0][0],c.pts[0][1],0];
    };
    const out=[];
    const push=(p)=>{
      /* 同一位置不重复放灯（拐角灯与均布灯撞车时保留拐角那一盏） */
      for(const q of out) if(Math.hypot(q[0]-p[0],q[1]-p[1])<0.45) return;
      out.push(p);
    };
    /* ① 拐角优先：折线内顶点各一盏，朝向取拐出去那一段 */
    for(let i=1;i<c.pts.length-1;i++) push(at(segs[i].s));
    /* ② 再按 4.2 米上限均布补灯（短走廊至少 2 盏，保持原来的观感） */
    const STEP=4.2;
    const n=Math.max(2,Math.ceil(total/STEP));
    for(let k=0;k<n;k++) push(at(total*(k+0.5)/n));
    return out;
  }
  function corrJoinsRoom(r,c){return !!(r&&c&&(c.a===r.id||c.b===r.id));}

  /* ---- 渲染方向与配色（纯计算，不碰 canvas） ---- */
  function ready(im){return im&&im.complete&&im.naturalWidth>0;}
  function rowForAng(ang){
    const c=Math.cos(ang),s=Math.sin(ang);
    if(Math.abs(c)>=Math.abs(s)) return c>0?ROW.right:ROW.left;
    return s>0?ROW.down:ROW.up;
  }
  function dirAng(a){
    if(!a)return 0;
    if(a.dir==='left')return Math.PI;
    if(a.dir==='up')return -Math.PI/2;
    if(a.dir==='down')return Math.PI/2;
    return 0;
  }
  function workStyle(a){
    if(a._doing==='med')return {c:SKPal.green,icon:'cross',glow:'rgba(63,191,140,.12)'};
    if(a._doing==='ammo')return {c:SKPal.sand,icon:'bullet',glow:'rgba(224,169,75,.12)'};
    if(a._doing==='search')return {c:SKPal.n200,icon:'lens',glow:'rgba(127,211,240,.10)'};
    if(a._doing==='selfRevive')return {c:SKPal.greenBright,icon:'selfRevive',glow:'rgba(76,232,168,.18)'};
    if(a._doing==='revive')return {c:SKPal.greenBright,icon:'revive',glow:'rgba(95,224,168,.14)'};
    if(a._doing==='breaker')return {c:SKPal.n200,icon:'lever',glow:'rgba(127,211,240,.12)'};
    return {c:SKPal.sandBright,icon:'wrench',glow:'rgba(237,187,99,.11)'};
  }
  function pipeTint(rid){
    const c=PIPE_TINT[rid]||[168,150,255];
    return {a:(v)=>'rgba('+c[0]+','+c[1]+','+c[2]+','+v+')',
            dim:(v)=>'rgba('+Math.round(c[0]*0.82)+','+Math.round(c[1]*0.82)+','+Math.round(c[2]*0.88)+','+v+')'};
  }
  function k1(p){return p<0.35?p/0.35*0.6:(0.6+(p-0.35)/0.65*0.4);}

  /* ---- 空闲锚点与邻舱（2026-11-19 · A12 徘徊修复）----------------
     用户口径：「有时候会莫名其妙跑到角落然后走回来，尽量减少徘徊」。
     根因两条：
       ① randIn 在房间矩形里**均匀取点**，贴墙与四个角都会被抽到；
       ② 到了之后 path 一空就立刻再抽一个**全船随机房间**，于是「角落→另一个角落」。
     这里给两件纯函数：idleSpot 取内缩锚点，idleRoom 只在本舱/邻舱里挑。
     坐标是地图世界坐标（米），与 M.rooms[].rect 同一口径。 */
  function idleSpot(r){
    const g = global.SKGeo;
    const [x0, y0, w, h] = r.rect;
    const inset = Math.min(2.4, w / 4, h / 4);
    for (let k = 0; k < 16; k++) {
      const x = x0 + inset + Math.random() * Math.max(0.2, w - inset * 2);
      const y = y0 + inset + Math.random() * Math.max(0.2, h - inset * 2);
      if (g.free(x, y) && g.inPoly(x, y, r.poly)) return [x, y];
    }
    /* 小房间 / 摆满家具：退回房间中心附近的可走点，不再贴墙站 */
    return g.nearestFree(x0 + w / 2, y0 + h / 2);
  }
  function idleRoom(cur){
    const M = global.SKMapData;
    if (!cur) return M.rooms[0];
    if (Math.random() < 0.72) return cur;          /* 七成留在本舱 */
    const cx = cur.rect[0] + cur.rect[2] / 2, cy = cur.rect[1] + cur.rect[3] / 2;
    const near = M.rooms.filter(q => q !== cur &&
      Math.hypot(q.rect[0] + q.rect[2] / 2 - cx, q.rect[1] + q.rect[3] / 2 - cy) < 20);
    return near.length ? near[Math.floor(Math.random() * near.length)] : cur;
  }

  global.SKT2Space = Object.freeze({
    /* 第一批：运行常量（拆分前与 game.js 一致）
       2026-11-07 用户裁定：全体移动速度 4.2 → 4.0，拖尸 2.7 → 2.5。
       game.js 的 moveSpeed() 与 tools/test-v3.cjs 的断言都读这两个真源。 */
    MOVE_SPEED: 4.0,
    DRAG_SPEED: 2.3,
    GHOST_TASK_CAP: GHOST_TASK_CAP,
    SPECT_SPEED: 9,
    DOOR_OPEN_R: 3.0,
    DOOR_CLOSE_R: 3.6,
    DOOR_SPEED: 4.0,
    DOOR_W: 1.8,
    DOOR_PASS: 0.6,
    /* 第四批：真源表 */
    ROW: ROW, PIPE_TINT: PIPE_TINT,
    /* 第四批：几何 / 数值纯函数 */
    ghostTaskPts: ghostTaskPts, ghostTaskAllowed: ghostTaskAllowed,
    ghostTaskCap: ghostTaskCap,
    botDead: botDead, botHp: botHp,
    corridorLampPos: corridorLampPos, corrJoinsRoom: corrJoinsRoom,
    ready: ready, rowForAng: rowForAng, dirAng: dirAng, workStyle: workStyle,
    pipeTint: pipeTint, k1: k1,
    /* 2026-11-19 A12：空闲走位的锚点与邻舱选择（纯函数，不读对局状态） */
    idleSpot: idleSpot, idleRoom: idleRoom
  });
})(typeof window !== 'undefined' ? window : globalThis);

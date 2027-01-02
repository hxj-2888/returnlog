/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 空间与资源
 * definedBy : 地图设计构造
 * truth     : js/engine/geo.js#几何与A*
 * verify    : tools/map-check.cjs
 * flag      : F  (F=现行事实 / N=规范裁定)
 * note      : 几何 / 寻路 / 视线
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * SKGeo · 几何 / 可行走网格 / A* 寻路 / 视线（返航录V3 · 2026-10-29）
 * -------------------------------------------------------------
 * 职责：   多边形命中、走廊判定、房间查询、可行走网格（含家具硬掩体）、
 *          A* 寻路、视线遮挡。
 * 不变量： · 只读 SKMapData，不读写对局状态、不读 DOM、不掷随机；
 *          · 寻路网格在脚本加载时一次性烘焙（GS = 0.4 米，用连续 canStand 采样），
 *            仅用于 A* 与粗筛；实时移动判定（canStand / resolveMove / pushOutStatic）
 *            走连续几何精确碰撞（空间桶局部查询，无网格中心偏移）；
 *          · 家具/掩体是硬阻挡，A* 与行走都不能穿过；
 *          · 船体外不可达：free() 对越界/墙外一律返回 false。
 * 依赖：   js/data/map.js（window.SKMapData），可选 js/data/maps/registry.js（window.SKMaps）
 * 对外：   window.SKGeo = { CW, GS, GW, GH, inPoly, d2seg, inCorr,
 *            roomAt, free, canStand, resolveMove, pushOutStatic, nearestFree, pathClear, smoothPath,
 *            astar, astarCalls/astarReset（A* 调用计数，门禁 A10）, idx, segX, los, losWalls,
 *            coverMeta, coverBlocksMove, coverBlocksSight, coverBlocksBullet,
 *            losSight, losBullet, segHitsPoly, rayHitsSlantedWalls, rebuild,
 *            AGENT_R, WALL_MARGIN }
 * ============================================================= */
(function (global) {
  'use strict';

  let M = (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) || global.SKMapData;
  if (!M) throw new Error('SKGeo: 缺少 SKMapData，请先加载 js/data/map.js');
  let CW = (M.scale && M.scale.corridor_w) || 3.2;
  /* V4.2：寻路网格细化为 0.4 米并用连续 canStand 烘焙；实时移动不再读网格 */
  const GS = 0.4;
  let GW = Math.ceil(M.bounds.w / GS), GH = Math.ceil(M.bounds.h / GS);
  /* 角色物理碰撞半径（对齐视觉脚底占地半径 0.30 米）、子弹命中半径与墙沿安全余量 */
  const AGENT_R = 0.30;
  const HIT_R = 0.34;
  const CORR_NAV_PAD = AGENT_R + 0.04;
  const WALL_MARGIN = 0.06;
  const MAX_MOVE_R = 0.60;
  const CORR_PAD = 0.12;

  /* 四档掩体默认兜底（独立运行仅加载 map.js 时使用） */
  const DEFAULT_COVER_META = Object.freeze({
    tier: 'high',
    blocksMove: true,
    blocksSight: true,
    blocksBullet: true,
    hitRMul: 0,
    material: 'steel'
  });
  const _WALKABLE_KINDS = {
    pond: 1, ecosys_pond: 1, rug: 1, floor_rug: 1, carpet: 1, airlock_vent: 1
  };
  const _metaCache = new Map();
  let _metaCacheOwner = null;
  const _coverFlagCache = new WeakMap();
  function coverMeta(kind) {
    const owner = (global.SKMaps && typeof global.SKMaps.current === 'function') ? global.SKMaps.current() : M;
    if (owner !== _metaCacheOwner) { _metaCache.clear(); _metaCacheOwner = owner; }
    if (kind && _metaCache.has(kind)) return _metaCache.get(kind);
    const m = _coverMetaUncached(kind);
    if (kind) _metaCache.set(kind, m);
    return m;
  }
  function _coverMetaUncached(kind) {
    if (global.SKMaps && typeof global.SKMaps.coverMeta === 'function') {
      return global.SKMaps.coverMeta(kind);
    }
    if (kind && M && M.COVER_META && M.COVER_META[kind]) {
      return M.COVER_META[kind];
    }
    if (kind && _WALKABLE_KINDS[kind]) {
      return {
        tier: kind === 'airlock_vent' ? 'knee' : 'low',
        blocksMove: false,
        blocksSight: false,
        blocksBullet: false,
        hitRMul: kind === 'airlock_vent' ? 0.85 : 1,
        material: 'steel'
      };
    }
    return DEFAULT_COVER_META;
  }
  function coverFlags(c) {
    if (!c || typeof c !== 'object') return { m: false, s: false, b: false };
    let f = _coverFlagCache.get(c);
    if (f) return f;
    let m = false, s = false, b = false;
    if (!c.walkable && !c.passable && c.w > 0 && c.h > 0) {
      if (typeof c.blocksMove === 'boolean') m = c.blocksMove;
      else {
        const k = String(c.kind || '');
        if (!_WALKABLE_KINDS[k]) { const meta = coverMeta(k); m = meta ? (meta.blocksMove !== false) : true; }
      }
      if (typeof c.blocksSight === 'boolean') s = c.blocksSight;
      else { const meta = coverMeta(c.kind); s = !!(meta && meta.blocksSight); }
      if (typeof c.blocksBullet === 'boolean') b = c.blocksBullet;
      else { const meta = coverMeta(c.kind); b = !!(meta && meta.blocksBullet); }
    }
    f = { m: m, s: s, b: b };
    _coverFlagCache.set(c, f);
    return f;
  }
  function coverBlocksMove(c) { return coverFlags(c).m; }
  function coverBlocksSight(c) { return coverFlags(c).s; }
  function coverBlocksBullet(c) { return coverFlags(c).b; }

    function inPoly(x,y,p){let c=false;
      if(!p||p.length<3)return false;
      for(let i=0,j=p.length-1;i<p.length;j=i++){
        const xi=p[i][0],yi=p[i][1],xj=p[j][0],yj=p[j][1];
        if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))c=!c;}
      return c;}
    function _inRoom(x,y,r){
      if(!r||!inPoly(x,y,r.poly))return false;
      if(Array.isArray(r.holes)){
        for(let i=0;i<r.holes.length;i++) if(inPoly(x,y,r.holes[i]))return false;
      }
      return true;
    }
    function d2seg(x,y,ax,ay,bx,by){
      const dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy;
      let t=L2?((x-ax)*dx+(y-ay)*dy)/L2:0; t=Math.max(0,Math.min(1,t));
      const px=ax+t*dx,py=ay+t*dy; return Math.hypot(x-px,y-py);}
    function inCorr(x,y){
      for(const c of (M.corridors||[])){
        const hw=(c.w||CW)/2;
        for(let i=0;i<c.pts.length-1;i++){
          const a=c.pts[i],b=c.pts[i+1];
          if(d2seg(x,y,a[0],a[1],b[0],b[1])<=hw) return c;
        }
      }
      return null;}
    function roomAt(x,y){for(const r of (M.rooms||[])) if(_inRoom(x,y,r)) return r; return null;}
    
    /* ---------------- 可行走网格 ---------------- */
    /* 掩体是硬阻挡：家具、培养罐、货箱都不能穿过（airlock_vent 等可踩掩体除外）。 */
    let walk=new Uint8Array(GW*GH);
    function _wallBlocksPoint(x,y,w){
      if(!w)return false;
      var mapHW = (typeof M.wallHalfThick === 'number' && M.wallHalfThick > 0) ? M.wallHalfThick : 0;
      var poly = _wallPolyOf(w);
      if(poly) return inPoly(x,y,poly);
      var seg = _wallSegOf(w);
      if(!seg) return false;
      var hw = mapHW;
      if(!Array.isArray(w) && typeof w.halfW === 'number' && w.halfW >= 0) hw = w.halfW;
      return d2seg(x,y,seg[0],seg[1],seg[2],seg[3]) < (0.36 + hw);
    }
    function build(){
      _buildMoveIndex();
      for(var gy=0;gy<GH;gy++)for(var gx=0;gx<GW;gx++){
        var x=(gx+.5)*GS,y=(gy+.5)*GS;
        walk[gy*GW+gx]=_staticCanStand(x,y,AGENT_R)?1:0;
      }
      _corrGridRef=null;
      _prebuildLosTables();
    }
    /* 预构建静态 LOS 加速表：墙段扁平 TypedArray + 按视野/弹道分层过滤后的掩体及包围盒。
       只做包围盒超集粗筛，候选内仍走原精确判定，布尔结果逐位一致。 */
    var _wallSegFlat=new Float64Array(0), _wallPolyLOS=[], _sightCoverList=[], _bulletCoverList=[], _allCoverList=[];
    /* 静态几何空间桶索引（业界 broad-phase uniform grid）：把墙段与分层掩体按 AABB 归入 4 米边长的网格桶，
       射线检测只遍历与射线包围盒相交桶内的候选对象，窄阶段判定函数保持原样，结果布尔逐位一致。 */
    var _GEO_SP = 4.0;
    var _wSegGrid=new Map(), _wSegQMark=new Uint32Array(0), _wSegQList=new Int32Array(0), _wSegStamp=1;
    var _sightCovGrid=new Map(), _bulletCovGrid=new Map(), _covQMark=new Uint32Array(0), _covQList=new Int32Array(0), _covStamp=1;
    function _fillGridForBoxes(grid, boxes, count, getBox){
      for(let i=0;i<count;i++){
        const b=getBox(boxes[i]); if(!b)continue;
        const gx0=Math.floor(b[0]/_GEO_SP), gx1=Math.floor(b[2]/_GEO_SP);
        const gy0=Math.floor(b[1]/_GEO_SP), gy1=Math.floor(b[3]/_GEO_SP);
        for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){
          const key=gx*100003+gy;
          let arr=grid.get(key); if(!arr){arr=[];grid.set(key,arr);}
          arr.push(i);
        }
      }
    }
    function _markBoxIntoGrid(grid, qMark, qList, minX, minY, maxX, maxY, stamp){
      let cnt=0;
      const gx0=Math.floor(minX/_GEO_SP), gx1=Math.floor(maxX/_GEO_SP);
      const gy0=Math.floor(minY/_GEO_SP), gy1=Math.floor(maxY/_GEO_SP);
      for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){
        const arr=grid.get(gx*100003+gy); if(!arr)continue;
        for(let k=0;k<arr.length;k++){
          const id=arr[k];
          if(qMark[id]!==stamp){ qMark[id]=stamp; qList[cnt++]=id; }
        }
      }
      return cnt;
    }
    function _buildCoverEntry(c){
      let bx0,by0,bx1,by1;
      if(Array.isArray(c.poly)&&c.poly.length>=3){
        bx0=1e9;by0=1e9;bx1=-1e9;by1=-1e9;
        for(let i=0;i<c.poly.length;i++){
          const px=c.poly[i][0],py=c.poly[i][1];
          if(px<bx0)bx0=px; if(px>bx1)bx1=px; if(py<by0)by0=py; if(py>by1)by1=py;
        }
      }else{bx0=c.x;by0=c.y;bx1=c.x+c.w;by1=c.y+c.h;}
      return {c:c,bx0:bx0,by0:by0,bx1:bx1,by1:by1,poly:(Array.isArray(c.poly)&&c.poly.length>=3)?c.poly:null};
    }
    function _prebuildLosTables(){
      const walls=M.walls||[];
      const segs=[]; _wallPolyLOS=[];
      for(let i=0;i<walls.length;i++){
        const w=walls[i];
        const sg=_wallSegOf(w);
        if(sg){ segs.push(sg); continue; }
        const pg=_wallPolyOf(w);
        if(pg) _wallPolyLOS.push(pg);
      }
      _wallSegFlat=new Float64Array(segs.length*4);
      for(let i=0;i<segs.length;i++){
        const sg=segs[i];
        _wallSegFlat[i*4]=sg[0];_wallSegFlat[i*4+1]=sg[1];
        _wallSegFlat[i*4+2]=sg[2];_wallSegFlat[i*4+3]=sg[3];
      }
      _sightCoverList=[];_bulletCoverList=[];_allCoverList=[];
      const raw=M.cover||[];
      for(let i=0;i<raw.length;i++){
        const c=raw[i];
        if(!c)continue;
        const e=_buildCoverEntry(c);
        _allCoverList.push(e);
        if(!(c.w>0&&c.h>0))continue;
        if(coverBlocksSight(c))_sightCoverList.push(e);
        if(coverBlocksBullet(c))_bulletCoverList.push(e);
      }
      /* 重建静态空间桶与清空射线精确结果缓存 */
      _wSegGrid=new Map(); _sightCovGrid=new Map(); _bulletCovGrid=new Map();
      const wN=segs.length;
      if(_wSegQMark.length!==wN){ _wSegQMark=new Uint32Array(wN); _wSegQList=new Int32Array(wN); }
      /* 按墙段扁平数组直接填充空间桶索引（零临时数组分配） */
      const f=_wallSegFlat;
      for(let i=0;i<wN;i++){
        const ax=f[i*4],ay=f[i*4+1],bx=f[i*4+2],by=f[i*4+3];
        const x0=ax<bx?ax:bx, x1=ax>bx?bx:ax, y0=ay<by?ay:by, y1=ay>by?by:ay;
        const gx0=Math.floor(x0/_GEO_SP), gx1=Math.floor(x1/_GEO_SP), gy0=Math.floor(y0/_GEO_SP), gy1=Math.floor(y1/_GEO_SP);
        for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){
          const key=gx*100003+gy; let arr=_wSegGrid.get(key); if(!arr){arr=[];_wSegGrid.set(key,arr);} arr.push(i);
        }
      }
      const maxCov=Math.max(_sightCoverList.length, _bulletCoverList.length, 1);
      if(_covQMark.length!==maxCov){ _covQMark=new Uint32Array(maxCov); _covQList=new Int32Array(maxCov); }
      const covBox=function(e){ return [e.bx0,e.by0,e.bx1,e.by1]; };
      _fillGridForBoxes(_sightCovGrid, _sightCoverList, _sightCoverList.length, covBox);
      _fillGridForBoxes(_bulletCovGrid, _bulletCoverList, _bulletCoverList.length, covBox);
      _rayLosWallsCache.fill(0); _rayLosSightCache.fill(0); _rayLosBulletCache.fill(0);
    }
    function _segNum(x1,y1,x2,y2,ax,ay,bx,by){
      const r1=x2-x1,r2=y2-y1,s1=bx-ax,s2=by-ay;
      const den=r1*s2-r2*s1; if(Math.abs(den)<1e-9)return false;
      const t=((ax-x1)*s2-(ay-y1)*s1)/den;
      const u=((ax-x1)*r2-(ay-y1)*r1)/den;
      return t>=-1e-6&&t<=1+1e-6&&u>=-1e-6&&u<=1+1e-6;
    }
    /* 2D DDA 网格步进（Amanatides & Woo）：沿射线真实穿过的格子顺序前进、命中首堵墙立即退出，
       避免长对角线射线按 AABB 拉筐导致全图候选桶被打满；世代戳去重跨格墙段，窄阶段仍为原 _segNum/_polyHitsFiltered。 */
    function _walkDdaCells(x1,y1,x2,y2, onCell){
      let gx=Math.floor(x1/_GEO_SP), gy=Math.floor(y1/_GEO_SP);
      const ex=Math.floor(x2/_GEO_SP), ey=Math.floor(y2/_GEO_SP);
      const dx=x2-x1, dy=y2-y1;
      const stepX=dx>0?1:-1, stepY=dy>0?1:-1;
      const tDeltaX=dx!==0?Math.abs(_GEO_SP/dx):Infinity;
      const tDeltaY=dy!==0?Math.abs(_GEO_SP/dy):Infinity;
      let tMaxX=dx>0?(((gx+1)*_GEO_SP)-x1)/dx:(dx<0?(((gx)*_GEO_SP)-x1)/dx:Infinity);
      let tMaxY=dy>0?(((gy+1)*_GEO_SP)-y1)/dy:(dy<0?(((gy)*_GEO_SP)-y1)/dy:Infinity);
      let guard=0;
      while(guard++<512){
        if(onCell(gx,gy))return true;
        if(gx===ex&&gy===ey)break;
        if(tMaxX<tMaxY){ if(tMaxX>1)break; tMaxX+=tDeltaX; gx+=stepX; }
        else{ if(tMaxY>1)break; tMaxY+=tDeltaY; gy+=stepY; }
      }
      return false;
    }
    function _losWallsHit(x1,y1,x2,y2){
      for(let pi=0;pi<_wallPolyLOS.length;pi++){
        if(segHitsPoly(x1,y1,x2,y2,_wallPolyLOS[pi])) return true;
      }
      const f=_wallSegFlat;
      if(!f.length)return false;
      if(_wSegQMark.length!==(f.length>>2)){ _wSegQMark=new Uint32Array(f.length>>2); }
      _wSegStamp=(_wSegStamp+1)|0; if(_wSegStamp<=0||_wSegStamp>=2000000000){_wSegQMark.fill(0);_wSegStamp=1;}
      const st=_wSegStamp;
      return _walkDdaCells(x1,y1,x2,y2,function(gx,gy){
        const arr=_wSegGrid.get(gx*100003+gy); if(!arr)return false;
        for(let k=0;k<arr.length;k++){
          const id=arr[k]; if(_wSegQMark[id]===st)continue; _wSegQMark[id]=st;
          const i=id*4, ax=f[i],ay=f[i+1],bx=f[i+2],by=f[i+3];
          if(_segNum(x1,y1,x2,y2,ax,ay,bx,by))return true;
        }
        return false;
      });
    }
    function _coverListHitsGrid(grid, list, x1, y1, x2, y2){
      if(!list.length)return false;
      if(_covQMark.length<list.length){ _covQMark=new Uint32Array(list.length); }
      _covStamp=(_covStamp+1)|0; if(_covStamp<=0||_covStamp>=2000000000){_covQMark.fill(0);_covStamp=1;}
      const st=_covStamp;
      return _walkDdaCells(x1,y1,x2,y2,function(gx,gy){
        const arr=grid.get(gx*100003+gy); if(!arr)return false;
        for(let k=0;k<arr.length;k++){
          const id=arr[k]; if(_covQMark[id]===st)continue; _covQMark[id]=st;
          if(_polyHitsFiltered(list[id],x1,y1,x2,y2))return true;
        }
        return false;
      });
    }
    /* 静态几何 LOS 精确坐标结果缓存：键为 4 个精确浮点，值域跨帧有效；仅在静态地图/走廊掩体版本变化时清空 */
    const _rayLosWallsCache=new Float64Array(8192*6), _rayLosSightCache=new Float64Array(8192*6), _rayLosBulletCache=new Float64Array(8192*6);
    let _rayCacheCwRef=null, _rayCacheCwSeed=-999;
    function _rayCacheSync(){
      const cc=global.SKCorridorCover;
      const cw=(typeof _corrWalls==='function')?_corrWalls():null;
      const seed=(cc&&typeof cc.getSeed==='function')?cc.getSeed():0;
      if(cw!==_rayCacheCwRef||seed!==_rayCacheCwSeed){
        _rayLosWallsCache.fill(0); _rayLosSightCache.fill(0); _rayLosBulletCache.fill(0);
        _rayCacheCwRef=cw; _rayCacheCwSeed=seed;
      }
    }
    function _rayCacheLookup(cache, x1, y1, x2, y2){
      _rayCacheSync();
      const slot=((Math.imul(Math.round(x1*4096),73856093)^Math.imul(Math.round(y1*4096),19349663)^
                   Math.imul(Math.round(x2*4096),83492791)^Math.imul(Math.round(y2*4096),2654435761))>>>0)&8191;
      const b=slot*6;
      if(cache[b+5]===1&&cache[b]===x1&&cache[b+1]===y1&&cache[b+2]===x2&&cache[b+3]===y2)return cache[b+4]===1?true:false;
      return -1;
    }
    function _rayCacheStore(cache, x1, y1, x2, y2, val){
      const slot=((Math.imul(Math.round(x1*4096),73856093)^Math.imul(Math.round(y1*4096),19349663)^
                   Math.imul(Math.round(x2*4096),83492791)^Math.imul(Math.round(y2*4096),2654435761))>>>0)&8191;
      const b=slot*6;
      cache[b]=x1;cache[b+1]=y1;cache[b+2]=x2;cache[b+3]=y2;cache[b+4]=val?1:0;cache[b+5]=1;
    }
    function _polyHitsFiltered(e,x1,y1,x2,y2){
      const sMinX=x1<x2?x1:x2,sMaxX=x1>x2?x1:x2,sMinY=y1<y2?y1:y2,sMaxY=y1>y2?y1:y2;
      if(sMaxX<e.bx0||sMinX>e.bx1||sMaxY<e.by0||sMinY>e.by1)return false;
      if(e.poly)return segHitsPoly(x1,y1,x2,y2,e.poly);
      return segHitsAABB(x1,y1,x2,y2,e.c.x,e.c.y,e.c.x+e.c.w,e.c.y+e.c.h);
    }
    /* V4.2 连续几何精确碰撞：静态墙段 / 斜墙 / 掩体空间桶索引（_GEO_SP = 4.0），
       实时移动只查点周边 3×3 桶，避免每帧全量遍历。 */
    var _mvWallList = [], _mvCovList = [];
    var _maxWallHalfW = 0;
    var _mvWallGrid = new Map(), _mvCovGrid = new Map();
    var _mvWMark = new Uint32Array(0), _mvWQ = new Int32Array(0), _mvWStamp = 1;
    var _mvCMark = new Uint32Array(0), _mvCQ = new Int32Array(0), _mvCStamp = 1;

    function _wallSegOf(w) {
      if (!w) return null;
      if (Array.isArray(w)) {
        if (w.length === 2 && Array.isArray(w[0]) && typeof w[0][0] === 'number' && Array.isArray(w[1]) && typeof w[1][0] === 'number') {
          return [w[0][0], w[0][1], w[1][0], w[1][1]];
        }
        return null;
      }
      if (typeof w === 'object') {
        if (Array.isArray(w.poly)) return null;
        if (typeof w.x1 === 'number' && typeof w.y1 === 'number' && typeof w.x2 === 'number' && typeof w.y2 === 'number') {
          return [w.x1, w.y1, w.x2, w.y2];
        }
        if (typeof w.ax === 'number' && typeof w.ay === 'number' && typeof w.bx === 'number' && typeof w.by === 'number') {
          return [w.ax, w.ay, w.bx, w.by];
        }
        if (Array.isArray(w.a) && Array.isArray(w.b)) return [w.a[0], w.a[1], w.b[0], w.b[1]];
      }
      return null;
    }
    function _wallPolyOf(w) {
      if (!w) return null;
      if (Array.isArray(w) && w.length >= 3 && Array.isArray(w[0])) return w;
      if (typeof w === 'object' && !Array.isArray(w) && Array.isArray(w.poly) && w.poly.length >= 3) return w.poly;
      return null;
    }
    function _segObj(ax, ay, bx, by, halfW) {
      return { type: 0, ax: ax, ay: ay, bx: bx, by: by, halfW: halfW > 0 ? halfW : 0,
        x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
    }
    function _polyObj(poly) {
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (var i = 0; i < poly.length; i++) {
        var px = poly[i][0], py = poly[i][1];
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (py < y0) y0 = py; if (py > y1) y1 = py;
      }
      return { type: 1, poly: poly, x0: x0, y0: y0, x1: x1, y1: y1 };
    }
    function _obbObj(w) {
      var ex = Math.abs(w.cos) * w.hx + Math.abs(w.sin) * (w.hy || w.hx);
      var ey = Math.abs(w.sin) * w.hx + Math.abs(w.cos) * (w.hy || w.hx);
      return { type: 2, cx: w.cx, cy: w.cy, hx: w.hx, hy: (w.hy != null ? w.hy : w.hx),
        cos: w.cos, sin: w.sin || 0, x0: w.cx - ex, y0: w.cy - ey, x1: w.cx + ex, y1: w.cy + ey };
    }
    function _wallToEntry(w, mapHalfW) {
      if (!w) return null;
      var baseHW = (typeof mapHalfW === 'number' && mapHalfW > 0) ? mapHalfW : 0;
      var poly = _wallPolyOf(w);
      if (poly) return _polyObj(poly);
      if (typeof w === 'object' && !Array.isArray(w) && typeof w.cx === 'number' && typeof w.hx === 'number' && typeof w.cos === 'number') {
        return _obbObj(w);
      }
      var seg = _wallSegOf(w);
      if (!seg) return null;
      /* 单墙对象可声明 halfW 覆盖地图级 wallHalfThick；未声明回退地图默认半厚（Map 1 默认 0，行为不变） */
      var hw = baseHW;
      if (typeof w === 'object' && !Array.isArray(w) && typeof w.halfW === 'number' && w.halfW >= 0) hw = w.halfW;
      return _segObj(seg[0], seg[1], seg[2], seg[3], hw);
    }
    function _fillMoveGrid(grid, list) {
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        /* 掩体按最大角色半径外扩分桶；墙体按自身半厚外扩包围盒（大厚墙跨桶不漏检） */
        var ex = (e.type === 3) ? MAX_MOVE_R : ((e.type === 0 || e.type === 1) ? (e.halfW || 0) : 0);
        var gx0 = Math.floor((e.x0 - ex) / _GEO_SP), gx1 = Math.floor((e.x1 + ex) / _GEO_SP);
        var gy0 = Math.floor((e.y0 - ex) / _GEO_SP), gy1 = Math.floor((e.y1 + ex) / _GEO_SP);
        for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {
          var key = gx * 100003 + gy;
          var arr = grid.get(key); if (!arr) { arr = []; grid.set(key, arr); }
          arr.push(i);
        }
      }
    }
    function _buildMoveIndex() {
      _mvWallList = []; _mvCovList = [];
      _mvWallGrid = new Map(); _mvCovGrid = new Map();
      var mapHalfW = (typeof M.wallHalfThick === 'number' && M.wallHalfThick > 0) ? M.wallHalfThick : 0;
      var walls = M.walls || [], slanted = M.slantedWalls || [];
      for (var i = 0; i < walls.length; i++) {
        var e = _wallToEntry(walls[i], mapHalfW); if (e) _mvWallList.push(e);
      }
      for (var j = 0; j < slanted.length; j++) {
        var e2 = _wallToEntry(slanted[j], mapHalfW); if (e2) _mvWallList.push(e2);
      }
      var maxHW = 0;
      for (var hi = 0; hi < _mvWallList.length; hi++) {
        if (_mvWallList[hi].type === 0 && _mvWallList[hi].halfW > maxHW) maxHW = _mvWallList[hi].halfW;
      }
      _maxWallHalfW = maxHW;
      var raw = M.cover || [];
      for (var k = 0; k < raw.length; k++) {
        var c = raw[k];
        if (!c || !coverBlocksMove(c)) continue;
        var poly = (Array.isArray(c.poly) && c.poly.length >= 3) ? c.poly : null;
        var x0, y0, x1, y1;
        if (poly) {
          x0 = 1e9; y0 = 1e9; x1 = -1e9; y1 = -1e9;
          for (var pi = 0; pi < poly.length; pi++) {
            var px = poly[pi][0], py = poly[pi][1];
            if (px < x0) x0 = px; if (px > x1) x1 = px;
            if (py < y0) y0 = py; if (py > y1) y1 = py;
          }
        } else {
          if (!(c.w > 0 && c.h > 0)) continue;
          x0 = c.x; y0 = c.y; x1 = c.x + c.w; y1 = c.y + c.h;
        }
        _mvCovList.push({ type: 3, c: c, poly: poly, x0: x0, y0: y0, x1: x1, y1: y1 });
      }
      if (_mvWMark.length !== _mvWallList.length) { _mvWMark = new Uint32Array(_mvWallList.length); _mvWQ = new Int32Array(_mvWallList.length); }
      if (_mvCMark.length !== _mvCovList.length) { _mvCMark = new Uint32Array(_mvCovList.length); _mvCQ = new Int32Array(_mvCovList.length); }
      _fillMoveGrid(_mvWallGrid, _mvWallList);
      _fillMoveGrid(_mvCovGrid, _mvCovList);
      _mvWStamp = 1; _mvCStamp = 1;
      _mvWMark.fill(0); _mvCMark.fill(0);
    }
    /* 点所在桶及其相邻 3×3 桶（掩体桶已按 MAX_MOVE_R 外扩，墙桶按原始 AABB 入桶） */
    function _queryMove(grid, mark, qlist, x, y, pad) {
      var gx0 = Math.floor((x - pad) / _GEO_SP), gx1 = Math.floor((x + pad) / _GEO_SP);
      var gy0 = Math.floor((y - pad) / _GEO_SP), gy1 = Math.floor((y + pad) / _GEO_SP);
      var cnt = 0;
      for (var gy = gy0; gy <= gy1; gy++) for (var gx = gx0; gx <= gx1; gx++) {
        var arr = grid.get(gx * 100003 + gy); if (!arr) continue;
        for (var k = 0; k < arr.length; k++) {
          var id = arr[k];
          if (mark[id] !== 0) continue;
          mark[id] = 1; qlist[cnt++] = id;
        }
      }
      return cnt;
    }
    function _resetMarks(mark, qlist, cnt) {
      for (var i = 0; i < cnt; i++) mark[qlist[i]] = 0;
    }
    /* 圆-矩形精确推出（need 为圆心所需离边距离；内部沿最近边推出，外部沿最近点法线推出） */
    function _rectPush(x, y, x0, y0, x1, y1, need) {
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        var dl = x - x0, dr = x1 - x, dt = y - y0, db = y1 - y;
        var m = Math.min(dl, dr, dt, db);
        if (m === dl) return { x: x0 - need, y: y };
        if (m === dr) return { x: x1 + need, y: y };
        if (m === dt) return { x: x, y: y0 - need };
        return { x: x, y: y1 + need };
      }
      var cx = x < x0 ? x0 : (x > x1 ? x1 : x);
      var cy = y < y0 ? y0 : (y > y1 ? y1 : y);
      var dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      if (d >= need) return null;
      if (d < 1e-9) {
        /* 落在边界线上：沿最近边外推 */
        var l = Math.min(x - x0, x1 - x, y - y0, y1 - y);
        if (l === x - x0) return { x: x0 - need, y: y };
        if (l === x1 - x) return { x: x1 + need, y: y };
        if (l === y - y0) return { x: x, y: y0 - need };
        return { x: x, y: y1 + need };
      }
      var k = (need - d) / d;
      return { x: x + dx * k, y: y + dy * k };
    }
    function _polyEdgeInfo(x, y, poly) {
      var best = 1e9, bpx = 0, bpy = 0, bex = 0, bey = 0;
      for (var i = 0, n = poly.length; i < n; i++) {
        var a = poly[i], b = poly[(i + 1) % n];
        var dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
        var t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        var px = a[0] + t * dx, py = a[1] + t * dy;
        var d = Math.hypot(x - px, y - py);
        if (d < best) { best = d; bpx = px; bpy = py; bex = a[0]; bey = a[1]; }
      }
      return { d: best, px: bpx, py: bpy };
    }
    function _polyPush(x, y, poly, need) {
      var inside = inPoly(x, y, poly);
      var info = _polyEdgeInfo(x, y, poly);
      if (inside) {
        var vx = info.px - x, vy = info.py - y, d = info.d;
        if (d < 1e-9) {
          /* 恰在边上：用多边形质心反向作为外法线 */
          var cx = 0, cy = 0;
          for (var i = 0; i < poly.length; i++) { cx += poly[i][0]; cy += poly[i][1]; }
          cx /= poly.length; cy /= poly.length;
          var ox = info.px - cx, oy = info.py - cy, ol = Math.hypot(ox, oy) || 1;
          return { x: info.px + ox / ol * need, y: info.py + oy / ol * need };
        }
        return { x: info.px + vx / d * need, y: info.py + vy / d * need };
      }
      if (info.d >= need) return null;
      var dx = x - info.px, dy = y - info.py, dd = info.d;
      if (dd < 1e-9) return null;
      var k = (need - dd) / dd;
      return { x: x + dx * k, y: y + dy * k };
    }
    function _wallEntryPush(e, x, y, need) {
      if (e.type === 0) {
        var dx = e.bx - e.ax, dy = e.by - e.ay, L2 = dx * dx + dy * dy;
        var t = L2 ? ((x - e.ax) * dx + (y - e.ay) * dy) / L2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        var px = e.ax + t * dx, py = e.ay + t * dy;
        var ddx = x - px, ddy = y - py, d = Math.hypot(ddx, ddy);
        if (d >= need) return null;
        if (d < 1e-9) {
          var len = Math.sqrt(L2) || 1;
          return { x: x - dy / len * need, y: y + dx / len * need };
        }
        var k = (need - d) / d;
        return { x: x + ddx * k, y: y + ddy * k };
      }
      if (e.type === 1) return _polyPush(x, y, e.poly, need);
      if (e.type === 2) {
        var rx = x - e.cx, ry = y - e.cy;
        var lx = rx * e.cos + ry * e.sin, ly = -rx * e.sin + ry * e.cos;
        var p = _rectPush(lx, ly, -e.hx, -e.hy, e.hx, e.hy, need);
        if (!p) return null;
        return { x: e.cx + p.x * e.cos - p.y * e.sin, y: e.cy + p.x * e.sin + p.y * e.cos };
      }
      return null;
    }
    function _covEntryPush(e, x, y, need) {
      if (e.poly) return _polyPush(x, y, e.poly, need);
      return _rectPush(x, y, e.x0, e.y0, e.x1, e.y1, need);
    }
    /* 连续静态碰撞判定（不含动态走廊掩体）：房间/走廊归属 + 墙/斜墙精确距离 + 掩体圆距 */
    function _moveBlocked(x, y, r) {
      var needW = r + WALL_MARGIN;
      var qPad = needW + _maxWallHalfW;
      var n = _queryMove(_mvWallGrid, _mvWMark, _mvWQ, x, y, qPad);
      for (var i = 0; i < n; i++) {
        var e = _mvWallList[_mvWQ[i]];
        var needE = needW + (e.halfW || 0);
        if (x < e.x0 - needE || x > e.x1 + needE || y < e.y0 - needE || y > e.y1 + needE) continue;
        if (_wallEntryPush(e, x, y, needE)) { _resetMarks(_mvWMark, _mvWQ, n); return true; }
      }
      _resetMarks(_mvWMark, _mvWQ, n);
      var m = _queryMove(_mvCovGrid, _mvCMark, _mvCQ, x, y, r);
      for (var j = 0; j < m; j++) {
        var ce = _mvCovList[_mvCQ[j]];
        if (x < ce.x0 - r || x > ce.x1 + r || y < ce.y0 - r || y > ce.y1 + r) continue;
        if (_covEntryPush(ce, x, y, r)) { _resetMarks(_mvCMark, _mvCQ, m); return true; }
      }
      _resetMarks(_mvCMark, _mvCQ, m);
      return false;
    }
    function _inRoomsOrCorr(x, y) {
      var rooms = M.rooms || [];
      for (var i = 0; i < rooms.length; i++) if (_inRoom(x, y, rooms[i])) return true;
      if (inCorr(x, y)) return true;
      /* 房间/走廊边界容差：真实墙体由墙段连续距离阻挡，这里只兜住门洞中线上的浮点边界点 */
      for (var ri = 0; ri < rooms.length; ri++) {
        var poly = rooms[ri].poly; if (!poly) continue;
        for (var k = 0, n = poly.length; k < n; k++) {
          var a = poly[k], b = poly[(k + 1) % n];
          if (d2seg(x, y, a[0], a[1], b[0], b[1]) <= 0.06) return true;
        }
      }
      return false;
    }
    function _staticCanStand(x, y, r) {
      return _inRoomsOrCorr(x, y) && !_moveBlocked(x, y, r);
    }
    function pushOutStatic(px, py, r) {
      var rad = (r != null && r > 0) ? r : AGENT_R;
      var x = px, y = py, hit = false, needW = rad + WALL_MARGIN;
      var qPad = needW + _maxWallHalfW;
      for (var pass = 0; pass < 4; pass++) {
        var moved = false;
        var n = _queryMove(_mvWallGrid, _mvWMark, _mvWQ, x, y, qPad);
        for (var i = 0; i < n; i++) {
          var e = _mvWallList[_mvWQ[i]];
          var needE = needW + (e.halfW || 0);
          if (x < e.x0 - needE || x > e.x1 + needE || y < e.y0 - needE || y > e.y1 + needE) continue;
          var p = _wallEntryPush(e, x, y, needE);
          if (p) { x = p.x; y = p.y; moved = true; hit = true; }
        }
        _resetMarks(_mvWMark, _mvWQ, n);
        var m = _queryMove(_mvCovGrid, _mvCMark, _mvCQ, x, y, rad);
        for (var j = 0; j < m; j++) {
          var ce = _mvCovList[_mvCQ[j]];
          if (x < ce.x0 - rad || x > ce.x1 + rad || y < ce.y0 - rad || y > ce.y1 + rad) continue;
          var q = _covEntryPush(ce, x, y, rad);
          if (q) { x = q.x; y = q.y; moved = true; hit = true; }
        }
        _resetMarks(_mvCMark, _mvCQ, m);
        if (!moved) break;
      }
      return { hit: hit, x: x, y: y };
    }

    build();
    function _corrWalls(){
      const cc=global.SKCorridorCover;
      if(!cc||typeof cc.getWalls!=='function')return null;
      const w=cc.getWalls();
      return (Array.isArray(w)&&w.length)?w:null;
    }
    function _corrPointBlocked(x,y,pad){
      const cw=_corrWalls();
      if(!cw)return false;
      const cc=global.SKCorridorCover;
      const p=pad==null?CORR_PAD:pad;
      if(cc&&typeof cc.pointBlocked==='function')return cc.pointBlocked(x,y,p);
      if(cc&&typeof cc.pointInWall==='function'){
        for(let i=0;i<cw.length;i++) if(cc.pointInWall(cw[i],x,y,p))return true;
        return false;
      }
      for(let i=0;i<cw.length;i++){
        const c=cw[i];
        if(c&&x>=c.x-p&&x<=c.x+c.w+p&&y>=c.y-p&&y<=c.y+c.h+p)return true;
      }
      return false;
    }
    function _corrSegBlocked(x0,y0,x1,y1,pad){
      const cc=global.SKCorridorCover;
      if(!cc)return false;
      const p=pad==null?0:pad;
      if(typeof cc.anySegHits==='function')return cc.anySegHits(x0,y0,x1,y1,p);
      const cw=_corrWalls();
      if(!cw)return false;
      if(typeof cc.segHitsWall==='function'){
        for(let i=0;i<cw.length;i++) if(cc.segHitsWall(cw[i],x0,y0,x1,y1,p))return true;
      }
      return false;
    }
    function _staticFree(x,y){const gx=Math.floor(x/GS),gy=Math.floor(y/GS);
      return gx>=0&&gy>=0&&gx<GW&&gy<GH&&walk[gy*GW+gx]===1;}
    function free(x,y){
      if(!_staticFree(x,y))return false;
      return !_corrPointBlocked(x,y,CORR_PAD);
    }
    /* V4.2：连续几何精确碰撞（实时移动口径）。walk 网格只服务 A* / 粗筛，不再参与此判定。 */
    function canStand(x,y,r){
      const rad=(r!=null&&r>0)?r:AGENT_R;
      if(!_staticCanStand(x,y,rad))return false;
      return !_corrPointBlocked(x,y,rad);
    }
    function pushOutCorridor(px,py,r){
      const cw=_corrWalls();
      if(!cw)return {hit:false,x:px,y:py};
      const cc=global.SKCorridorCover;
      if(cc&&typeof cc.pushOutAll==='function')return cc.pushOutAll(px,py,(r!=null&&r>0)?r:AGENT_R);
      if(!cc||typeof cc.pushOutCircle!=='function')return {hit:false,x:px,y:py};
      const rad=(r!=null&&r>0)?r:AGENT_R;
      let x=px,y=py,hitAny=false;
      for(let i=0;i<cw.length;i++){
        const res=cc.pushOutCircle(cw[i],x,y,rad);
        if(res&&res.hit){x=res.x;y=res.y;hitAny=true;}
      }
      return {hit:hitAny,x:x,y:y};
    }
    function resolveMove(ox,oy,nx,ny,r){
      const rad=(r!=null&&r>0)?r:AGENT_R;
      if(canStand(nx,ny,rad))return {hit:false,x:nx,y:ny};
      /* 先连续推离静态墙/斜墙/掩体，再串联走廊动态 OBB 推离；迭代两轮处理墙角 */
      let x=nx,y=ny;
      for(let i=0;i<3;i++){
        const ps=pushOutStatic(x,y,rad); if(ps.hit){x=ps.x;y=ps.y;}
        const pc=pushOutCorridor(x,y,rad); if(pc&&pc.hit){x=pc.x;y=pc.y;}
        if(canStand(x,y,rad))return {hit:true,x:x,y:y};
      }
      /* 轴向贴墙滑行（连续判定） */
      if(Math.abs(nx-ox)>1e-4&&canStand(nx,oy,rad))return {hit:true,x:nx,y:oy};
      if(Math.abs(ny-oy)>1e-4&&canStand(ox,ny,rad))return {hit:true,x:ox,y:ny};
      return {hit:true,x:ox,y:oy};
    }
    function inCover(x,y,maxDist){
      const d=(maxDist!=null&&maxDist>0)?maxDist:0.75;
      const cc=global.SKCorridorCover;
      if(cc&&typeof cc.nearestWall==='function'){
        const nw=cc.nearestWall(x,y,d);
        if(nw)return true;
      }
      for(let i=0;i<M.cover.length;i++){
        const c=M.cover[i];
        if(x>=c.x-d&&x<=c.x+c.w+d&&y>=c.y-d&&y<=c.y+c.h+d)return true;
      }
      return false;
    }
    function nearestFree(x,y,minR){
      const rad=(minR!=null&&minR>0)?minR:AGENT_R;
      /* 返回点必须同时满足连续 canStand 与所在寻路格可走，避免 A* 起点落进非行走格 */
      if(canStand(x,y,rad)&&_staticFree(x,y))return[x,y];
      const gx0=Math.floor(x/GS),gy0=Math.floor(y/GS);
      for(let r=1;r<=14;r++){
        for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
          if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
          const gx=gx0+dx,gy=gy0+dy;
          if(gx<0||gy<0||gx>=GW||gy>=GH)continue;
          if(walk[gy*GW+gx]!==1)continue;
          const nx=(gx+.5)*GS,ny=(gy+.5)*GS;
          if(canStand(nx,ny,rad))return[nx,ny];
        }
      }
      if(canStand(x,y,rad))return[x,y];
      return[x,y];}
    
    /* 细粒度可行走碰撞场惰性缓存（0.1 米分辨率，每格每局最多算一次 free()，之后纯 Uint8Array 读取） */
    const FGS=0.1;
    var _fgState=null,_fgW=0,_fgH=0,_fgRef=null,_fgLen=-1,_fgSeed=-1,_fgLastStep=-1;
    function _fgEnsure(){
      const step=(typeof global!=='undefined'&&global.__SK_LOGIC_STEP__)?global.__SK_LOGIC_STEP__:-1;
      if(_fgState&&step>=0&&_fgLastStep===step)return;
      _fgLastStep=step;
      const cc=global.SKCorridorCover;
      const cw=_corrWalls();
      const ref=cw||null, len=cw?cw.length:0, seed=(cc&&typeof cc.getSeed==='function')?cc.getSeed():0;
      if(_fgState&&_fgRef===ref&&_fgLen===len&&_fgSeed===seed&&_fgW===Math.ceil(M.bounds.w/FGS)+2)return;
      _fgW=Math.ceil(M.bounds.w/FGS)+2;_fgH=Math.ceil(M.bounds.h/FGS)+2;
      _fgState=new Uint8Array(_fgW*_fgH);
      _fgRef=ref;_fgLen=len;_fgSeed=seed;
    }
    function _fineFree(x,y){
      _fgEnsure();
      const fx=Math.floor(x/FGS),fy=Math.floor(y/FGS);
      if(fx<0||fy<0||fx>=_fgW||fy>=_fgH)return false;
      const ii=fy*_fgW+fx,st=_fgState[ii];
      if(st)return st===1;
      const xc=(fx+0.5)*FGS,yc=(fy+0.5)*FGS;
      const ok=canStand(xc,yc,CORR_NAV_PAD);
      _fgState[ii]=ok?1:2;
      return ok;
    }
    function pathClear(x1,y1,x2,y2){
      if(_corrSegBlocked(x1,y1,x2,y2,CORR_NAV_PAD))return false;
      const d=Math.hypot(x2-x1,y2-y1), n=Math.max(2,Math.ceil(d/0.12));
      /* 平滑时留 0.16 米贴墙余量：采样点走 0.1 米预缓存碰撞场，与原三点 free() 间距完全同公式 */
      const px=d?-(y2-y1)/d*0.16:0, py=d?(x2-x1)/d*0.16:0;
      for(let i=1;i<n;i++){
        const t=i/n, x=x1+(x2-x1)*t, y=y1+(y2-y1)*t;
        if(!_fineFree(x,y)||!_fineFree(x+px,y+py)||!_fineFree(x-px,y-py))return false;
      }
      return true;
    }
    function smoothPath(out){
      if(!out||out.length<3)return out;
      const res=[out[0]]; let i=0;
      while(i<out.length-1){
        let j=out.length-1;
        for(;j>i+1;j--) if(pathClear(out[i][0],out[i][1],out[j][0],out[j][1]))break;
        res.push(out[j]); i=j;
      }
      return res;
    }
    /* ---------------- 房间主连通域（2026-12-31）：复活/落点防“可站立口袋” ----------------
       掩体与厚墙会把舱室边角围成可站立却四面走不通的孤立小块（如生态舱花槽、引擎室反应堆侧沿）。
       仅用 canStand 过滤仍会把角色/真人放进这些“边缘口袋”导致原地卡死。
       这里按 0.2 米栅格对每个房间做静态连通域（_staticCanStand + 房间多边形），
       只保留最大连通域作为合法复活/落点区；缓存随地图 rebuild 自动失效。 */
    const MAIN_STEP = 0.2;
    let _mainAreaOwner = null;
    let _mainAreaCache = new Map();
    function _mainAreaOf(room, r){
      if(!room || !Array.isArray(room.poly) || room.poly.length < 3) return null;
      if(_mainAreaOwner !== M){ _mainAreaOwner = M; _mainAreaCache = new Map(); }
      const rad = (r != null && r > 0) ? r : AGENT_R;
      const key = (room.id || '') + '|' + rad;
      let a = _mainAreaCache.get(key);
      if(a && a.room === room) return a;
      const rect = room.rect;
      if(!rect){ a = { room: room, ok: false }; _mainAreaCache.set(key, a); return a; }
      const x0 = rect[0], y0 = rect[1];
      const cols = Math.max(1, Math.floor(rect[2] / MAIN_STEP) + 1);
      const rows = Math.max(1, Math.floor(rect[3] / MAIN_STEP) + 1);
      const n = cols * rows;
      const open = new Uint8Array(n);
      for(let j = 0; j < rows; j++) for(let i = 0; i < cols; i++){
        const x = x0 + i * MAIN_STEP, y = y0 + j * MAIN_STEP;
        if(!_inRoom(x, y, room)) continue;
        if(!_staticCanStand(x, y, rad)) continue;
        open[j * cols + i] = 1;
      }
      const comp = new Int32Array(n).fill(-1);
      const queue = new Int32Array(n);
      let bestId = -1, bestCnt = 0, compCount = 0;
      for(let s0 = 0; s0 < n; s0++){
        if(!open[s0] || comp[s0] >= 0) continue;
        const cid = compCount++;
        let head = 0, tail = 0; queue[tail++] = s0; comp[s0] = cid; let cnt = 0;
        while(head < tail){
          const cur = queue[head++]; const ci = cur % cols, cj = (cur - ci) / cols; cnt++;
          if(ci + 1 < cols){ const q = cur + 1; if(open[q] && comp[q] < 0){ comp[q] = cid; queue[tail++] = q; } }
          if(ci - 1 >= 0){ const q = cur - 1; if(open[q] && comp[q] < 0){ comp[q] = cid; queue[tail++] = q; } }
          if(cj + 1 < rows){ const q = cur + cols; if(open[q] && comp[q] < 0){ comp[q] = cid; queue[tail++] = q; } }
          if(cj - 1 >= 0){ const q = cur - cols; if(open[q] && comp[q] < 0){ comp[q] = cid; queue[tail++] = q; } }
        }
        if(cnt > bestCnt){ bestCnt = cnt; bestId = cid; }
      }
      if(bestId < 0){ a = { room: room, ok: false }; _mainAreaCache.set(key, a); return a; }
      const main = new Uint8Array(n);
      let bx = 0, by = 0, bn = 0;
      for(let k = 0; k < n; k++) if(comp[k] === bestId){ main[k] = 1; const ci = k % cols, cj = (k - ci) / cols; bx += x0 + ci * MAIN_STEP; by += y0 + cj * MAIN_STEP; bn++; }
      const cx = bx / bn, cy = by / bn;
      /* 锚点：主连通域内离质心最近的可站立格点（供所有选点兜底，保证永不回退到口袋） */
      let ax = cx, ay = cy, ad = 1e18;
      for(let k = 0; k < n; k++) if(main[k]){
        const ci = k % cols, cj = (k - ci) / cols;
        const px = x0 + ci * MAIN_STEP, py = y0 + cj * MAIN_STEP;
        const d = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if(d < ad){ ad = d; ax = px; ay = py; }
      }
      a = { room: room, ok: true, x0: x0, y0: y0, cols: cols, rows: rows, step: MAIN_STEP, main: main, anchor: [ax, ay], mainCells: bn };
      _mainAreaCache.set(key, a);
      return a;
    }
    function inRoomMain(room, x, y, r){
      if(!room) return true;
      const a = _mainAreaOf(room, r);
      if(!a || !a.ok) return true;
      const i = Math.round((x - a.x0) / a.step), j = Math.round((y - a.y0) / a.step);
      if(i < 0 || j < 0 || i >= a.cols || j >= a.rows) return false;
      return a.main[j * a.cols + i] === 1;
    }
    function roomMainPoint(room, r){
      const a = _mainAreaOf(room, r);
      if(!a || !a.ok) return null;
      return [a.anchor[0], a.anchor[1]];
    }
    let ASTAR_N=0;   /* A* 调用计数：门禁 A10 用它盯"重排风暴"（每 0.2 秒一次是上限） */
    /* 零分配 A* 工作区（2026-12-20）：预分配定长缓冲区 + 世代戳（stamp），彻底消除每次寻路 403KB GC 与 O(N²) open 数组扫描 */
    var _corrGrid=null, _corrGridRef=null, _corrGridLen=-1, _corrGridSeed=-999;
    function _getCorrGrid(){
      const cc=global.SKCorridorCover;
      const cw=_corrWalls();
      if(!cc||!cw)return null;
      const seed=typeof cc.getSeed==='function'?cc.getSeed():0;
      if(_corrGrid&&_corrGridRef===cw&&_corrGridLen===cw.length&&_corrGridSeed===seed&&_corrGrid.length===_AN)return _corrGrid;
      const g=new Uint8Array(_AN);
      for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){
        const ni=gy*GW+gx;
        g[ni]=walk[ni]===1&&!_corrPointBlocked((gx+.5)*GS,(gy+.5)*GS,CORR_NAV_PAD)?1:0;
      }
      _corrGrid=g;_corrGridRef=cw;_corrGridLen=cw.length;_corrGridSeed=seed;
      return g;
    }
    let _AN=GW*GH;
    let _aG=new Float32Array(_AN);
    let _aF=new Float32Array(_AN);
    let _aPrev=new Int32Array(_AN);
    let _aSeen=new Uint32Array(_AN);
    let _aClosed=new Uint32Array(_AN);
    let _aHeap=new Int32Array(_AN+1);
    let _aStamp=0;
    function rebuild(mapData){
      const nextM=mapData||(global.SKMaps&&typeof global.SKMaps.current==='function'&&global.SKMaps.current())||global.SKMapData;
      if(!nextM||!nextM.bounds)return false;
      M=nextM;
      /* BUG-10：切图即失效三组静态射线缓存并重置走廊掩体缓存键，避免走廊掩体未重建时命中上一张图结果 */
      _rayLosWallsCache.fill(0); _rayLosSightCache.fill(0); _rayLosBulletCache.fill(0);
      _rayCacheCwRef=null; _rayCacheCwSeed=-999;
      _mainAreaOwner=null; _mainAreaCache=new Map();
      CW=(M.scale&&M.scale.corridor_w)||3.2;
      const nextGW=Math.ceil(M.bounds.w/GS), nextGH=Math.ceil(M.bounds.h/GS);
      const nextN=nextGW*nextGH;
      GW=nextGW; GH=nextGH;
      if(nextN!==_AN){
        _AN=nextN;
        walk=new Uint8Array(_AN);
        _aG=new Float32Array(_AN);
        _aF=new Float32Array(_AN);
        _aPrev=new Int32Array(_AN);
        _aSeen=new Uint32Array(_AN);
        _aClosed=new Uint32Array(_AN);
        _aHeap=new Int32Array(_AN+1);
        _aStamp=0;
      }else{
        walk.fill(0);
      }
      build();
      return true;
    }
    function astar(sx,sy,tx,ty){
      ASTAR_N++;
      const s=nearestFree(sx,sy,CORR_NAV_PAD),t=nearestFree(tx,ty,CORR_NAV_PAD);
      const s0x=Math.floor(s[0]/GS),s0y=Math.floor(s[1]/GS),t0x=Math.floor(t[0]/GS),t0y=Math.floor(t[1]/GS);
      /* 目标/起点可能被 nearestFree 原样返回地图外坐标：必须先越界退出，
         否则 idx 为负，prev[负数] === undefined，重建路径会死循环。 */
      if(s0x<0||s0y<0||s0x>=GW||s0y>=GH||
         t0x<0||t0y<0||t0x>=GW||t0y>=GH)return null;
      if(s0x===t0x&&s0y===t0y)return[[t[0],t[1]]];
      const gS=s0y*GW+s0x,gT=t0y*GW+t0x;
      const _cg=_getCorrGrid();
      const cellOk=(gx,gy)=>{
        const ni=gy*GW+gx;
        return _cg?(_cg[ni]===1):(walk[ni]===1);
      };
      if(gS<0||gT<0||gS>=_AN||gT>=_AN||!cellOk(s0x,s0y)||!cellOk(t0x,t0y))return null;
      _aStamp=(_aStamp+1)|0;
      if(_aStamp===0){_aSeen.fill(0);_aClosed.fill(0);_aStamp=1;}
      const st=_aStamp;
      const g=_aG,f=_aF,prev=_aPrev,seen=_aSeen,closed=_aClosed,heap=_aHeap;
      let hLen=0;
      const hPush=(node)=>{
        let i=++hLen;
        const fn=f[node];
        while(i>1){
          const p=i>>1,pn=heap[p];
          if(f[pn]<=fn)break;
          heap[i]=pn;i=p;
        }
        heap[i]=node;
      };
      const hPop=()=>{
        const top=heap[1];
        const last=heap[hLen--];
        if(hLen>0){
          let i=1;const fl=f[last];
          while(true){
            let l=i<<1;
            if(l>hLen)break;
            let best=l,bf=f[heap[l]];
            const r=l+1;
            if(r<=hLen&&f[heap[r]]<bf){best=r;bf=f[heap[r]];}
            if(fl<=bf)break;
            heap[i]=heap[best];i=best;
          }
          heap[i]=last;
        }
        return top;
      };
      seen[gS]=st;g[gS]=0;f[gS]=Math.hypot(s0x-t0x,s0y-t0y);prev[gS]=-1;
      hPush(gS);
      let guard=0;
      while(hLen>0&&guard++<40000){
        const cur=hPop();
        if(closed[cur]===st)continue;
        closed[cur]=st;
        if(cur===gT)break;
        const cx=cur%GW,cy=(cur/GW)|0,gc=g[cur];
        for(let dy=-1;dy<=1;dy++){
          const ny=cy+dy;
          if(ny<0||ny>=GH)continue;
          const row=ny*GW,crow=cy*GW;
          for(let dx=-1;dx<=1;dx++){
            if(!dx&&!dy)continue;
            const nx=cx+dx;
            if(nx<0||nx>=GW)continue;
            const ni=row+nx;
            if(closed[ni]===st||!cellOk(nx,ny))continue;
            if(dx&&dy&&(!cellOk(nx,cy)||!cellOk(cx,ny)))continue;
            const ng=gc+(dx&&dy?1.414:1);
            if(seen[ni]!==st||ng<g[ni]-1e-6){
              seen[ni]=st;g[ni]=ng;
              const hx=nx-t0x,hy=ny-t0y;
              f[ni]=ng+Math.sqrt(hx*hx+hy*hy);
              prev[ni]=cur;
              hPush(ni);
            }
          }
        }
      }
      if(seen[gT]!==st||prev[gT]<0)return null;
      const out=[];let c=gT,gr=0;
      while(c!==-1&&c!==gS&&gr++<_AN){
        out.push([(c%GW+.5)*GS,(((c/GW)|0)+.5)*GS]);
        c=prev[c];
      }
      if(c!==gS)return null;
      out.reverse(); out.push(t);
      return smoothPath(out);
    }
    function idx(x,y){return y*GW+x;}
    
    /* ---------------- 视线 ---------------- */
    function segX(a,b,c,d){
      const r1=b[0]-a[0],r2=b[1]-a[1],s1=d[0]-c[0],s2=d[1]-c[1];
      const den=r1*s2-r2*s1; if(Math.abs(den)<1e-9)return false;
      const t=((c[0]-a[0])*s2-(c[1]-a[1])*s1)/den;
      const u=((c[0]-a[0])*r2-(c[1]-a[1])*r1)/den;
      return t>0.001&&t<0.999&&u>=0&&u<=1;
    }
    /* Map 2 多边形与 45° 斜墙射线判定 */
    function segHitsPoly(x1,y1,x2,y2,poly){
      if(!Array.isArray(poly)||poly.length<3)return false;
      let minX=1e9,minY=1e9,maxX=-1e9,maxY=-1e9;
      for(let i=0;i<poly.length;i++){
        const px=poly[i][0],py=poly[i][1];
        if(px<minX)minX=px; if(px>maxX)maxX=px;
        if(py<minY)minY=py; if(py>maxY)maxY=py;
      }
      const sMinX=x1<x2?x1:x2, sMaxX=x1>x2?x1:x2;
      const sMinY=y1<y2?y1:y2, sMaxY=y1>y2?y1:y2;
      if(sMaxX<minX||sMinX>maxX||sMaxY<minY||sMinY>maxY)return false;
      if(inPoly(x1,y1,poly)||inPoly(x2,y2,poly)||inPoly((x1+x2)*0.5,(y1+y2)*0.5,poly))return true;
      const a=[x1,y1],b=[x2,y2];
      for(let i=0,n=poly.length;i<n;i++){
        if(segX(a,b,poly[i],poly[(i+1)%n]))return true;
      }
      return false;
    }
    function _segHitsSlantedItem(x1,y1,x2,y2,w){
      if(!w)return false;
      if(Array.isArray(w)){
        if(w.length===2&&Array.isArray(w[0])&&typeof w[0][0]==='number'&&Array.isArray(w[1])&&typeof w[1][0]==='number'){
          return segX([x1,y1],[x2,y2],w[0],w[1]);
        }
        if(w.length>=3&&Array.isArray(w[0]))return segHitsPoly(x1,y1,x2,y2,w);
        return false;
      }
      if(typeof w==='object'){
        if(Array.isArray(w.poly))return segHitsPoly(x1,y1,x2,y2,w.poly);
        if(typeof w.cx==='number'&&typeof w.hx==='number'&&typeof w.cos==='number'){
          const cc=global.SKCorridorCover;
          if(cc&&typeof cc.segHitsWall==='function')return cc.segHitsWall(w,x1,y1,x2,y2,0);
          const rx0=x1-w.cx, ry0=y1-w.cy;
          const ox=rx0*w.cos+ry0*w.sin, oy=-rx0*w.sin+ry0*w.cos;
          const sdx=x2-x1, sdy=y2-y1;
          const dx=sdx*w.cos+sdy*w.sin, dy=-sdx*w.sin+sdy*w.cos;
          let tmin=0.001,tmax=0.999;
          if(Math.abs(dx)<1e-9){if(ox<-w.hx||ox>w.hx)return false;}
          else{let t1=(-w.hx-ox)/dx,t2=(w.hx-ox)/dx;if(t1>t2){const t=t1;t1=t2;t2=t;}if(t1>tmin)tmin=t1;if(t2<tmax)tmax=t2;if(tmin>tmax)return false;}
          if(Math.abs(dy)<1e-9){if(oy<-w.hy||oy>w.hy)return false;}
          else{let t1=(-w.hy-oy)/dy,t2=(w.hy-oy)/dy;if(t1>t2){const t=t1;t1=t2;t2=t;}if(t1>tmin)tmin=t1;if(t2<tmax)tmax=t2;if(tmin>tmax)return false;}
          return tmin<=tmax&&tmax>0.001&&tmin<0.999;
        }
        if(typeof w.x1==='number'&&typeof w.y1==='number'&&typeof w.x2==='number'&&typeof w.y2==='number'){
          return segX([x1,y1],[x2,y2],[w.x1,w.y1],[w.x2,w.y2]);
        }
        if(typeof w.ax==='number'&&typeof w.ay==='number'&&typeof w.bx==='number'&&typeof w.by==='number'){
          return segX([x1,y1],[x2,y2],[w.ax,w.ay],[w.bx,w.by]);
        }
        if(Array.isArray(w.a)&&Array.isArray(w.b))return segX([x1,y1],[x2,y2],w.a,w.b);
      }
      return false;
    }
    function rayHitsSlantedWalls(x1,y1,x2,y2,walls){
      const list=walls!==undefined?walls:(M&&M.slantedWalls);
      if(!Array.isArray(list)||!list.length)return false;
      for(let i=0;i<list.length;i++) if(_segHitsSlantedItem(x1,y1,x2,y2,list[i]))return true;
      return false;
    }
    function _coverHitsSeg(c,x1,y1,x2,y2){
      if(Array.isArray(c.poly)&&c.poly.length>=3)return segHitsPoly(x1,y1,x2,y2,c.poly);
      return segHitsAABB(x1,y1,x2,y2,c.x,c.y,c.x+c.w,c.y+c.h);
    }
    function los(x1,y1,x2,y2){
      if(_losWallsHit(x1,y1,x2,y2))return false;
      if(rayHitsSlantedWalls(x1,y1,x2,y2))return false;
      const sMinX=x1<x2?x1:x2,sMaxX=x1>x2?x1:x2,sMinY=y1<y2?y1:y2,sMaxY=y1>y2?y1:y2;
      for(let i=0;i<_allCoverList.length;i++){
        const e=_allCoverList[i];
        if(sMaxX<e.bx0||sMinX>e.bx1||sMaxY<e.by0||sMinY>e.by1)continue;
        if(e.poly){if(segHitsPoly(x1,y1,x2,y2,e.poly))return false;continue;}
        const c=e.c, ax=c.x, ay=c.y, bx=c.x+c.w, by=c.y+c.h;
        if(_segNum(x1,y1,x2,y2,ax,ay,bx,ay)||_segNum(x1,y1,x2,y2,bx,ay,bx,by)||
           _segNum(x1,y1,x2,y2,bx,by,ax,by)||_segNum(x1,y1,x2,y2,ax,by,ax,ay))return false;
      }
      if(_corrSegBlocked(x1,y1,x2,y2,0))return false;
      return true;
    }
    /* 分层视线/弹道判定：仅 high 掩体挡视野；high + glass 掩体截停子弹 */
    function losSight(x1,y1,x2,y2){
      const hit=_rayCacheLookup(_rayLosSightCache,x1,y1,x2,y2);
      if(hit!==-1)return hit;
      const res=!(_losWallsHit(x1,y1,x2,y2))&&!rayHitsSlantedWalls(x1,y1,x2,y2)
        &&!_coverListHitsGrid(_sightCovGrid,_sightCoverList,x1,y1,x2,y2)
        &&!_corrSegBlocked(x1,y1,x2,y2,0);
      _rayCacheStore(_rayLosSightCache,x1,y1,x2,y2,res);
      return res;
    }
    function losBullet(x1,y1,x2,y2){
      const hit=_rayCacheLookup(_rayLosBulletCache,x1,y1,x2,y2);
      if(hit!==-1)return hit;
      const res=!(_losWallsHit(x1,y1,x2,y2))&&!rayHitsSlantedWalls(x1,y1,x2,y2)
        &&!_coverListHitsGrid(_bulletCovGrid,_bulletCoverList,x1,y1,x2,y2)
        &&!_corrSegBlocked(x1,y1,x2,y2,0);
      _rayCacheStore(_rayLosBulletCache,x1,y1,x2,y2,res);
      return res;
    }
    /* 只算墙体：保安机器人坐在安保位家具里，用 los() 会被自己的机位挡住 */
    function losWalls(x1,y1,x2,y2){
      const hit=_rayCacheLookup(_rayLosWallsCache,x1,y1,x2,y2);
      if(hit!==-1)return hit;
      const res=!(_losWallsHit(x1,y1,x2,y2))&&!rayHitsSlantedWalls(x1,y1,x2,y2);
      _rayCacheStore(_rayLosWallsCache,x1,y1,x2,y2,res);
      return res;
    }
    
    
    function segHitsAABB(x0,y0,x1,y1,rx0,ry0,rx1,ry1){
      const dx=x1-x0, dy=y1-y0;
      let tmin=0.001, tmax=0.999;
      if(Math.abs(dx)<1e-9){
        if(x0<rx0||x0>rx1)return false;
      }else{
        const inv=1/dx;
        let t1=(rx0-x0)*inv, t2=(rx1-x0)*inv;
        if(t1>t2){const tmp=t1;t1=t2;t2=tmp;}
        if(t1>tmin)tmin=t1;
        if(t2<tmax)tmax=t2;
        if(tmin>tmax)return false;
      }
      if(Math.abs(dy)<1e-9){
        if(y0<ry0||y0>ry1)return false;
      }else{
        const inv=1/dy;
        let t1=(ry0-y0)*inv, t2=(ry1-y0)*inv;
        if(t1>t2){const tmp=t1;t1=t2;t2=tmp;}
        if(t1>tmin)tmin=t1;
        if(t2<tmax)tmax=t2;
        if(tmin>tmax)return false;
      }
      return tmin<=tmax&&tmax>0.001&&tmin<0.999;
    }

  const _geoExport = {
    GS: GS,
    AGENT_R: AGENT_R, HIT_R: HIT_R, CORR_NAV_PAD: CORR_NAV_PAD, WALL_MARGIN: WALL_MARGIN,
    inPoly: inPoly, d2seg: d2seg, inCorr: inCorr, roomAt: roomAt,
    free: free, fineFree: _fineFree, canStand: canStand, inCover: inCover,
    pushOutCorridor: pushOutCorridor, pushOutStatic: pushOutStatic, resolveMove: resolveMove,
    nearestFree: nearestFree, pathClear: pathClear,
    smoothPath: smoothPath, astar: astar, idx: idx, segX: segX,
    segHitsAABB: segHitsAABB,
    segHitsPoly: segHitsPoly, rayHitsSlantedWalls: rayHitsSlantedWalls,
    coverMeta: coverMeta, coverBlocksMove: coverBlocksMove,
    coverBlocksSight: coverBlocksSight, coverBlocksBullet: coverBlocksBullet,
    rebuild: rebuild,
    inRoomMain: inRoomMain, roomMainPoint: roomMainPoint,
    astarCalls: function () { return ASTAR_N; }, astarReset: function () { ASTAR_N = 0; },
    los: los, losWalls: losWalls, losSight: losSight, losBullet: losBullet
  };
  Object.defineProperties(_geoExport, {
    CW: { get: function () { return CW; }, enumerable: true },
    GW: { get: function () { return GW; }, enumerable: true },
    GH: { get: function () { return GH; }, enumerable: true }
  });
  global.SKGeo = Object.freeze(_geoExport);
})(typeof window !== 'undefined' ? window : globalThis);

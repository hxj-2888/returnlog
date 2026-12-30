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
 *          · 网格在脚本加载时一次性烘焙（GS = 0.6 格），运行期零分配；
 *          · 家具/掩体是硬阻挡，A* 与行走都不能穿过；
 *          · 船体外不可达：free() 对越界/墙外一律返回 false。
 * 依赖：   js/data/map.js（window.SKMapData），可选 js/data/maps/registry.js（window.SKMaps）
 * 对外：   window.SKGeo = { CW, GS, GW, GH, inPoly, d2seg, inCorr,
 *            roomAt, free, nearestFree, pathClear, smoothPath,
 *            astar, astarCalls/astarReset（A* 调用计数，门禁 A10）, idx, segX, los, losWalls,
 *            coverMeta, coverBlocksMove, coverBlocksSight, coverBlocksBullet,
 *            losSight, losBullet, segHitsPoly, rayHitsSlantedWalls, rebuild }
 * ============================================================= */
(function (global) {
  'use strict';

  let M = (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) || global.SKMapData;
  if (!M) throw new Error('SKGeo: 缺少 SKMapData，请先加载 js/data/map.js');
  let CW = (M.scale && M.scale.corridor_w) || 3.2;
  const GS = 0.6;
  let GW = Math.ceil(M.bounds.w / GS), GH = Math.ceil(M.bounds.h / GS);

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
      if(Array.isArray(w)){
        if(w.length===2&&Array.isArray(w[0])&&typeof w[0][0]==='number'&&Array.isArray(w[1])&&typeof w[1][0]==='number'){
          return d2seg(x,y,w[0][0],w[0][1],w[1][0],w[1][1])<0.36;
        }
        if(w.length>=3&&Array.isArray(w[0])) return inPoly(x,y,w);
      }else if(typeof w==='object'){
        if(Array.isArray(w.poly)) return inPoly(x,y,w.poly);
        if(typeof w.x1==='number'&&typeof w.y1==='number'&&typeof w.x2==='number'&&typeof w.y2==='number'){
          return d2seg(x,y,w.x1,w.y1,w.x2,w.y2)<0.36;
        }
        if(Array.isArray(w.a)&&Array.isArray(w.b)){
          return d2seg(x,y,w.a[0],w.a[1],w.b[0],w.b[1])<0.36;
        }
      }
      return false;
    }
    function build(){
      const cov=[];
      const rawCov=M.cover||[];
      for(let i=0;i<rawCov.length;i++){
        const c=rawCov[i];
        if(!coverBlocksMove(c))continue;
        if(Array.isArray(c.poly)&&c.poly.length>=3){
          cov.push({poly:c.poly,x0:c.x-.12,y0:c.y-.12,x1:c.x+c.w+.12,y1:c.y+c.h+.12});
        }else{
          cov.push({x0:c.x-.12,y0:c.y-.12,x1:c.x+c.w+.12,y1:c.y+c.h+.12});
        }
      }
      const rooms=M.rooms||[];
      const walls=M.walls||[];
      const slanted=M.slantedWalls||[];
      for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){
        const x=(gx+.5)*GS,y=(gy+.5)*GS; let ok=false;
        for(let ri=0;ri<rooms.length;ri++) if(_inRoom(x,y,rooms[ri])){ok=true;break;}
        if(!ok&&inCorr(x,y))ok=true;
        if(ok) for(let ci=0;ci<cov.length;ci++){
          const c=cov[ci];
          if(x>c.x0&&x<c.x1&&y>c.y0&&y<c.y1){
            if(!c.poly||inPoly(x,y,c.poly)){ok=false;break;}
          }
        }
        if(ok) for(let wi=0;wi<walls.length;wi++) if(d2seg(x,y,walls[wi][0][0],walls[wi][0][1],walls[wi][1][0],walls[wi][1][1])<.36){ok=false;break;}
        if(ok&&slanted.length) for(let si=0;si<slanted.length;si++) if(_wallBlocksPoint(x,y,slanted[si])){ok=false;break;}
        walk[gy*GW+gx]=ok?1:0;
      }
      _corrGridRef=null;
      _prebuildLosTables();
    }
    /* 预构建静态 LOS 加速表：墙段扁平 TypedArray + 按视野/弹道分层过滤后的掩体及包围盒。
       只做包围盒超集粗筛，候选内仍走原精确判定，布尔结果逐位一致。 */
    var _wallSegFlat=new Float64Array(0), _sightCoverList=[], _bulletCoverList=[], _allCoverList=[];
    /* 静态几何空间桶索引（业界 broad-phase uniform grid）：把墙段与分层掩体按 AABB 归入 4 格边长的网格桶，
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
      _wallSegFlat=new Float64Array(walls.length*4);
      for(let i=0;i<walls.length;i++){
        const w=walls[i];
        _wallSegFlat[i*4]=w[0][0];_wallSegFlat[i*4+1]=w[0][1];
        _wallSegFlat[i*4+2]=w[1][0];_wallSegFlat[i*4+3]=w[1][1];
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
      const wN=walls.length;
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
    build();
    const CORR_PAD = 0.12;
    /* 角色物理碰撞半径（对齐视觉脚底占地半径 0.30 格）与子弹命中躯干半径（0.34 格） */
    const AGENT_R = 0.30;
    const HIT_R = 0.34;
    const CORR_NAV_PAD = AGENT_R + 0.04;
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
    function canStand(x,y,r){
      if(!_staticFree(x,y))return false;
      const rad=(r!=null&&r>0)?r:AGENT_R;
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
      const po=pushOutCorridor(nx,ny,rad);
      if(po.hit&&canStand(po.x,po.y,rad))return {hit:true,x:po.x,y:po.y};
      if(canStand(nx,ny,rad))return {hit:false,x:nx,y:ny};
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
      if(canStand(x,y,rad))return[x,y];
      for(let r=1;r<=8;r++)for(let a=0;a<16;a++){
        const t=a/16*Math.PI*2,nx=x+Math.cos(t)*r*GS,ny=y+Math.sin(t)*r*GS;
        if(canStand(nx,ny,rad))return[nx,ny];}
      return[x,y];}
    
    /* 细粒度可行走碰撞场惰性缓存（0.1 格分辨率，每格每局最多算一次 free()，之后纯 Uint8Array 读取） */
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
      const ok=_staticFree(xc,yc)&&!_corrPointBlocked(xc,yc,CORR_NAV_PAD);
      _fgState[ii]=ok?1:2;
      return ok;
    }
    function pathClear(x1,y1,x2,y2){
      if(_corrSegBlocked(x1,y1,x2,y2,CORR_NAV_PAD))return false;
      const d=Math.hypot(x2-x1,y2-y1), n=Math.max(2,Math.ceil(d/0.12));
      /* 平滑时留 0.16 格贴墙余量：采样点走 0.1 格预缓存碰撞场，与原三点 free() 间距完全同公式 */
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
    AGENT_R: AGENT_R, HIT_R: HIT_R, CORR_NAV_PAD: CORR_NAV_PAD,
    inPoly: inPoly, d2seg: d2seg, inCorr: inCorr, roomAt: roomAt,
    free: free, fineFree: _fineFree, canStand: canStand, inCover: inCover,
    pushOutCorridor: pushOutCorridor, resolveMove: resolveMove,
    nearestFree: nearestFree, pathClear: pathClear,
    smoothPath: smoothPath, astar: astar, idx: idx, segX: segX,
    segHitsAABB: segHitsAABB,
    segHitsPoly: segHitsPoly, rayHitsSlantedWalls: rayHitsSlantedWalls,
    coverMeta: coverMeta, coverBlocksMove: coverBlocksMove,
    coverBlocksSight: coverBlocksSight, coverBlocksBullet: coverBlocksBullet,
    rebuild: rebuild,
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

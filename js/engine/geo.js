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
 * 依赖：   js/data/map.js（window.SKMapData）
 * 对外：   window.SKGeo = { CW, GS, GW, GH, inPoly, d2seg, inCorr,
 *            roomAt, free, nearestFree, pathClear, smoothPath,
 *            astar, astarCalls/astarReset（A* 调用计数，门禁 A10）, idx, segX, los, losWalls }
 * ============================================================= */
(function (global) {
  'use strict';

  const M = global.SKMapData;
  if (!M) throw new Error('SKGeo: 缺少 SKMapData，请先加载 js/data/map.js');
  const CW = M.scale.corridor_w;
  const GS = 0.6;
  const GW = Math.ceil(M.bounds.w / GS), GH = Math.ceil(M.bounds.h / GS);

    function inPoly(x,y,p){let c=false;
      for(let i=0,j=p.length-1;i<p.length;j=i++){
        const xi=p[i][0],yi=p[i][1],xj=p[j][0],yj=p[j][1];
        if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))c=!c;}
      return c;}
    function d2seg(x,y,ax,ay,bx,by){
      const dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy;
      let t=L2?((x-ax)*dx+(y-ay)*dy)/L2:0; t=Math.max(0,Math.min(1,t));
      const px=ax+t*dx,py=ay+t*dy; return Math.hypot(x-px,y-py);}
    function inCorr(x,y){
      for(const c of M.corridors){
        const hw=(c.w||CW)/2;
        for(let i=0;i<c.pts.length-1;i++){
          const a=c.pts[i],b=c.pts[i+1];
          if(d2seg(x,y,a[0],a[1],b[0],b[1])<=hw) return c;
        }
      }
      return null;}
    function roomAt(x,y){for(const r of M.rooms) if(inPoly(x,y,r.poly)) return r; return null;}
    
    /* ---------------- 可行走网格 ---------------- */
    /* 掩体是硬阻挡：家具、培养罐、货箱都不能穿过。掩体布局由地图保证
       每个房间仍有连通通路，并且不会形成夹缝或死路。 */
    const walk=new Uint8Array(GW*GH);
    (function build(){
      const cov=M.cover.map(c=>[c.x-.12,c.y-.12,c.x+c.w+.12,c.y+c.h+.12]);
      for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){
        const x=(gx+.5)*GS,y=(gy+.5)*GS; let ok=false;
        for(const r of M.rooms) if(inPoly(x,y,r.poly)){ok=true;break;}
        if(!ok&&inCorr(x,y))ok=true;
        if(ok) for(const c of cov) if(x>c[0]&&x<c[2]&&y>c[1]&&y<c[3]){ok=false;break;}
        if(ok) for(const w of M.walls) if(d2seg(x,y,w[0][0],w[0][1],w[1][0],w[1][1])<.36){ok=false;break;}
        walk[gy*GW+gx]=ok?1:0;
      }
    })();
    const CORR_PAD = 0.12;
    /* 角色物理碰撞半径（对齐视觉脚底占地半径 0.30 格）与子弹命中躯干半径（0.34 格） */
    const AGENT_R = 0.30;
    const HIT_R = 0.34;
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
    function nearestFree(x,y){
      if(free(x,y))return[x,y];
      for(let r=1;r<=8;r++)for(let a=0;a<16;a++){
        const t=a/16*Math.PI*2,nx=x+Math.cos(t)*r*GS,ny=y+Math.sin(t)*r*GS;
        if(free(nx,ny))return[nx,ny];}
      return[x,y];}
    
    function pathClear(x1,y1,x2,y2){
      if(_corrSegBlocked(x1,y1,x2,y2,CORR_PAD))return false;
      const d=Math.hypot(x2-x1,y2-y1), n=Math.max(2,Math.ceil(d/0.12));
      /* 平滑时留 0.16 格贴墙余量：只在采样点判 free() 会从墙角擦过去，
         AI 贴着墙角走时容易被 next-cell 判成不可走而卡死。 */
      const px=d?-(y2-y1)/d*0.16:0, py=d?(x2-x1)/d*0.16:0;
      for(let i=1;i<n;i++){
        const t=i/n, x=x1+(x2-x1)*t, y=y1+(y2-y1)*t;
        if(!free(x,y)||!free(x+px,y+py)||!free(x-px,y-py))return false;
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
    const _AN=GW*GH;
    const _aG=new Float32Array(_AN);
    const _aF=new Float32Array(_AN);
    const _aPrev=new Int32Array(_AN);
    const _aSeen=new Uint32Array(_AN);
    const _aClosed=new Uint32Array(_AN);
    const _aHeap=new Int32Array(_AN+1);
    let _aStamp=0;
    function astar(sx,sy,tx,ty){
      ASTAR_N++;
      const s=nearestFree(sx,sy),t=nearestFree(tx,ty);
      const s0x=Math.floor(s[0]/GS),s0y=Math.floor(s[1]/GS),t0x=Math.floor(t[0]/GS),t0y=Math.floor(t[1]/GS);
      /* 目标/起点可能被 nearestFree 原样返回地图外坐标：必须先越界退出，
         否则 idx 为负，prev[负数] === undefined，重建路径会死循环。 */
      if(s0x<0||s0y<0||s0x>=GW||s0y>=GH||
         t0x<0||t0y<0||t0x>=GW||t0y>=GH)return null;
      if(s0x===t0x&&s0y===t0y)return[[t[0],t[1]]];
      const gS=s0y*GW+s0x,gT=t0y*GW+t0x;
      const hasCorr=!!_corrWalls();
      const cellOk=(gx,gy)=>{
        const ni=gy*GW+gx;
        if(!walk[ni])return false;
        if(!hasCorr)return true;
        return !_corrPointBlocked((gx+.5)*GS,(gy+.5)*GS,CORR_PAD);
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
    function los(x1,y1,x2,y2){
      const a=[x1,y1],b=[x2,y2];
      for(const w of M.walls) if(segX(a,b,w[0],w[1]))return false;
      for(const c of M.cover){
        const p=[[c.x,c.y],[c.x+c.w,c.y],[c.x+c.w,c.y+c.h],[c.x,c.y+c.h]];
        for(let i=0;i<4;i++) if(segX(a,b,p[i],p[(i+1)%4]))return false;}
      if(_corrSegBlocked(x1,y1,x2,y2,0))return false;
      return true;
    }
    /* 只算墙体：保安机器人坐在安保位家具里，用 los() 会被自己的机位挡住 */
    function losWalls(x1,y1,x2,y2){
      const a=[x1,y1],b=[x2,y2];
      for(const w of M.walls) if(segX(a,b,w[0],w[1]))return false;
      return true;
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

  global.SKGeo = Object.freeze({
    CW: CW, GS: GS, GW: GW, GH: GH,
    AGENT_R: AGENT_R, HIT_R: HIT_R,
    inPoly: inPoly, d2seg: d2seg, inCorr: inCorr, roomAt: roomAt,
    free: free, canStand: canStand, inCover: inCover,
    pushOutCorridor: pushOutCorridor, resolveMove: resolveMove,
    nearestFree: nearestFree, pathClear: pathClear,
    smoothPath: smoothPath, astar: astar, idx: idx, segX: segX,
    segHitsAABB: segHitsAABB,
    astarCalls: function () { return ASTAR_N; }, astarReset: function () { ASTAR_N = 0; },
    los: los, losWalls: losWalls,
  });
})(typeof window !== 'undefined' ? window : globalThis);

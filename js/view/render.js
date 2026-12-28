/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T3
 * domain    : Canvas 2.5D 渲染表现层
 * definedBy : 地图底图 / 设施 / 角色 / 动作特效 / 小地图 / 战争迷雾
 * truth     : js/view/render.js#SKRender
 * verify    : npm test
 * flag      : F
 * note      : P1 从 js/game.js 拆出；只读对局状态 G，通过 R 注入渲染上下文
 * ============================================================== */
(function (global) {
  "use strict";

  function create(R) {
    let G = null;
    /* 世界坐标插值（2026-12-21）：角色精灵按 _px/_py + _interpAlpha 平滑绘制；
       所有挂在角色身上的文字 / 提示 / 血条 / 指示器必须用同一插值坐标，
       否则会相对精灵每帧抖动（「文字颤动」）。 */
    function _ia(){ return (G && typeof G._interpAlpha === 'number') ? G._interpAlpha : 1; }
    function drawCutRect(c, x, y, w, h, cut){
      const k=Math.min(cut==null?4:cut,Math.abs(w)*0.25,Math.abs(h)*0.25);
      if(k<=0.5){c.rect(x,y,w,h);return;}
      c.moveTo(x+k,y);c.lineTo(x+w,y);c.lineTo(x+w,y+h-k);
      c.lineTo(x+w-k,y+h);c.lineTo(x,y+h);c.lineTo(x,y+k);c.closePath();
    }
    function ixOf(a){ if(!a) return 0; const al=_ia(); return (a._px!=null && a._py!=null && Math.hypot(a.x-a._px,a.y-a._py)<=2.5) ? (a._px+(a.x-a._px)*al) : a.x; }
    function iyOf(a){ if(!a) return 0; const al=_ia(); return (a._px!=null && a._py!=null && Math.hypot(a.x-a._px,a.y-a._py)<=2.5) ? (a._py+(a.y-a._py)*al) : a.y; }
    let dpr = R.getDpr ? R.getDpr() : (global.devicePixelRatio || 1);
    const isMobRender = !!(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
    const {
      cv, ctx, M, IMG, VIEW, ROW, SX, SY, WX, WY, CW,
      ready, mapReady, rtImg, furnSprite, roomIdAt, roomNameById,
      camFocus, updateCamera, bodyNear, bodyPos, botPos, breakerPuller,
      collectInteractions, doorScanRule, inKnifeArc, isMyMate, lastAlienEvo,
      losNow, nearPoint, observerVisionAt, renderDevPanel, roundTableClaimSpot,
      roundTableCover, secJail, shotAimAng, supplyCoolLeft, actOffset, canSee,
      visibleAt, seatNo, tagName, corridorLampPos, pipeTint, rowForAng, dirAng, workStyle, k1,
      inCorr, roomAt, losWalls, DOOR_SCAN_TIME,
      ALIEN_DARK_R, HUMAN_DARK_R, HUMAN_LIGHT_R,
      MEDBOT_CHARGES, MEDBOT_COOLDOWN, MEDBOT_HEAL_TIME, SEC_ARC, SEC_RANGE, SEC_USES_MAX
    } = R;
    let BREAKER_LEVER=0;
    let PAT={};
    function patFor(r){
      const key=r.id+'|'+VIEW.s.toFixed(2);
      if(PAT[key])return PAT[key];
      const im=IMG['fl_'+r.id]||IMG['fl_transit'];
      if(!ready(im))return null;
      const p=ctx.createPattern(im,'repeat');
      const k=VIEW.s/32;
      if(p&&p.setTransform) p.setTransform(new DOMMatrix([k,0,0,k,0,0]));
      PAT[key]=p; return p;
    }
    
    /* ---------------- 渲染 ---------------- */
    /* 2.5D 底图：Blender 正交俯视（12° 倾角）渲出的整船，含地面/墙面/家具。
       贴图没加载完时退回老 cozy 平铺，保证首帧不空。 */
    function drawLegacyMap(){
      for(const c of M.corridors){
        const cw=(c.w||CW);
        ctx.strokeStyle='#1A2029';ctx.lineWidth=cw*VIEW.s;ctx.lineCap='butt';ctx.lineJoin='round';
        ctx.beginPath();c.pts.forEach((p,i)=>i?ctx.lineTo(SX(p[0]),SY(p[1])):ctx.moveTo(SX(p[0]),SY(p[1])));ctx.stroke();
        ctx.strokeStyle='#2A323E';ctx.lineWidth=1;
        ctx.beginPath();c.pts.forEach((p,i)=>i?ctx.lineTo(SX(p[0]),SY(p[1])):ctx.moveTo(SX(p[0]),SY(p[1])));ctx.stroke();
      }
      for(const r of M.rooms){
        const lit=G.lit[r.id];
        ctx.beginPath();r.poly.forEach((p,i)=>i?ctx.lineTo(SX(p[0]),SY(p[1])):ctx.moveTo(SX(p[0]),SY(p[1])));ctx.closePath();
        ctx.save();ctx.clip();
        const pat=patFor(r);
        if(pat){ctx.fillStyle=pat;}
        else{ctx.fillStyle=lit?'#1E2632':'#12171E';}
        ctx.fillRect(SX(r.rect[0])-2,SY(r.rect[1])-2,(r.rect[2]+4)*VIEW.s,(r.rect[3]+4)*VIEW.s);
        if(!lit){ctx.fillStyle='rgba(3,5,9,.62)';ctx.fillRect(SX(r.rect[0])-2,SY(r.rect[1])-2,(r.rect[2]+4)*VIEW.s,(r.rect[3]+4)*VIEW.s);}
        ctx.restore();
        ctx.strokeStyle=lit?'#39434F':'#22272F';ctx.lineWidth=1.5;ctx.stroke();
      }
      for(const c of M.cover){
        const im=IMG['fu_'+furnSprite(c.kind)];
        if(ready(im)){
          const ar=im.naturalWidth/im.naturalHeight;
          let w=c.w*VIEW.s, h=w/ar;
          const maxH=(c.h+0.9)*VIEW.s;
          if(h>maxH){h=maxH;w=h*ar;}
          ctx.drawImage(im,SX(c.x+c.w/2)-w/2,SY(c.y+c.h)-h,w,h);
        }else{
          ctx.fillStyle='#2E3742';ctx.beginPath();
          ctx.rect(SX(c.x),SY(c.y),c.w*VIEW.s,c.h*VIEW.s);ctx.fill();
        }
      }
    }
    /* 每条走廊两盏顶灯，配电室拉闸后整条走廊全熄（光晕 Sprite 与灯位表均做无损离屏缓存） */
    let _corrGlowSpr=null;
    let _corrLampCache=null;
    function getCorrGlowSpr(){
      if(_corrGlowSpr)return _corrGlowSpr;
      const c=document.createElement('canvas');
      c.width=192;c.height=104;
      const g=c.getContext('2d');
      g.save();
      g.translate(96,52);
      g.scale(1,1.25/2.35);
      const rad=g.createRadialGradient(0,0,0,0,0,92);
      rad.addColorStop(0,'rgba(220,226,232,.18)');
      rad.addColorStop(0.45,'rgba(195,205,216,.08)');
      rad.addColorStop(1,'rgba(160,170,182,0)');
      g.fillStyle=rad;
      g.beginPath();g.arc(0,0,92,0,7);g.fill();
      g.restore();
      _corrGlowSpr=c;
      return c;
    }
    function drawCorridorLights(T){
      if(!G)return;
      if(!_corrLampCache){
        _corrLampCache=[];
        for(const c of M.corridors){
          for(const p of corridorLampPos(c))_corrLampCache.push(p);
        }
      }
      const lit=!!G.corrLit;
      const s=VIEW.s;
      const glow=lit?getCorrGlowSpr():null;
      const gw=4.7*s, gh=2.5*s, ghw=gw*0.5, ghh=gh*0.5;
      const wScreen=typeof innerWidth==='number'?innerWidth:1280;
      const hScreen=typeof innerHeight==='number'?innerHeight:720;
      for(let i=0;i<_corrLampCache.length;i++){
        const p=_corrLampCache[i];
        const x=SX(p[0]),y=SY(p[1]);
        if(x<-gw||x>wScreen+gw||y<-gh||y>hScreen+gh)continue;
        if(lit)ctx.drawImage(glow,(x-ghw)|0,(y-ghh)|0,gw|0,gh|0);
        ctx.save();ctx.translate(x,y);ctx.rotate(p[2]);
        ctx.fillStyle=lit?'rgba(196,246,255,.92)':'rgba(54,61,70,.95)';
        ctx.fillRect(-0.34*s,-0.085*s,0.68*s,0.17*s);
        if(lit){
          ctx.fillStyle='rgba(255,255,255,'+(0.55+0.25*Math.sin(T*3+p[0])).toFixed(2)+')';
          ctx.fillRect(-0.26*s,-0.045*s,0.52*s,0.09*s);
        }
        ctx.restore();
      }
    }
    /* 人形机器人：脚在 (x,y)，总高约 1.15 格（与船员视觉同高）。
       自绘而不用船员素材：设施要能随时改配色/停摆态，且机器人没有 4 向行走图。 */
    function drawRobotBody(T,x,y,s,o){
      const dead=!!o.dead, face=o.face<0?-1:1, moving=!dead&&!!o.moving;
      const swing=moving?Math.sin(T*8):0;
      /* 身体颠簸 0.03 格；停摆时头部下沉 0.1 格，腿不摆 */
      const bob=moving?Math.abs(Math.sin(T*8))*0.03*s:0;
      const sink=dead?0.1*s:0;
      const base=dead?'#5B6572':o.base;
      const dark=dead?'#39404A':'rgba(12,16,21,.97)';
      ctx.save();ctx.translate(x,y);ctx.scale(face,1);
      ctx.fillStyle='rgba(0,0,0,.32)';
      ctx.beginPath();ctx.ellipse(0,0,.34*s,.12*s,0,0,7);ctx.fill();
      ctx.lineCap='round';
      /* 两条腿：前后摆动 */
      ctx.strokeStyle=base;ctx.lineWidth=.11*s;
      ctx.beginPath();ctx.moveTo(-.09*s,-.42*s+bob*.5);
      ctx.lineTo(-.09*s+swing*.16*s,0);ctx.stroke();
      ctx.beginPath();ctx.moveTo(.09*s,-.42*s+bob*.5);
      ctx.lineTo(.09*s-swing*.16*s,0);ctx.stroke();
      /* 手臂与腿反相摆动 */
      ctx.strokeStyle=dead?'#4E5663':base;ctx.lineWidth=.09*s;
      ctx.beginPath();ctx.moveTo(-.19*s,-.74*s+bob);
      ctx.lineTo(-.24*s-swing*.10*s,-.48*s+bob);ctx.stroke();
      ctx.beginPath();ctx.moveTo(.19*s,-.74*s+bob);
      ctx.lineTo(.24*s+swing*.10*s,-.48*s+bob);ctx.stroke();
      /* 躯干 + 头 */
      ctx.fillStyle=dark;ctx.strokeStyle=base;ctx.lineWidth=1.5;
      ctx.beginPath();drawCutRect(ctx,-.21*s,-.84*s+bob,.42*s,.44*s,3);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.arc(0,-1.0*s+bob+sink,.155*s,0,7);ctx.fill();ctx.stroke();
      /* 目镜 */
      ctx.fillStyle=dead?'rgba(90,100,115,.5)':o.accent;
      ctx.fillRect(-.08*s,-1.01*s+bob+sink,.16*s,.045*s);
      if(o.kind==='medbot'){
        /* 胸口十字 */
        ctx.fillStyle=dead?'#5B6572':o.accent;
        ctx.fillRect(-.05*s,-.69*s+bob,.1*s,.22*s);
        ctx.fillRect(-.11*s,-.63*s+bob,.22*s,.1*s);
      }else{
        /* 肩部警示条 + 胸前指示灯 */
        ctx.fillStyle=dead?'#5B6572':'#F0C674';
        ctx.fillRect(-.21*s,-.82*s+bob,.16*s,.055*s);
        ctx.fillStyle=dead?'#5B6572':o.accent;
        ctx.beginPath();ctx.arc(.08*s,-.64*s+bob,.035*s,0,7);ctx.fill();
      }
      ctx.restore();
    }
    /* 医疗机器人（2026-11-22 改为接地行走，不再悬浮）：贴地阴影 + 行走颠簸。 */
    function drawMedDrone(T,x,y,s,o){
      const dead=!!o.dead, exhausted=!!o.exhausted, moving=!dead&&!!o.moving;
      const bob=moving?Math.abs(Math.sin(T*8))*0.04*s:0;
      const cy=y-(dead?0.12*s:0.22*s)+bob;
      const base=dead?'#5B6572':(exhausted?'#8A6A45':'#8FA86B');
      const accent=dead?'#4E5663':(exhausted?'#D4B070':'#C8D8A8');
      ctx.save();
      /* 地面阴影：贴地行走 */
      ctx.fillStyle='rgba(0,0,0,'+(dead?0.34:0.26)+')';
      ctx.beginPath();ctx.ellipse(x,y-0.02*s,0.34*s,0.13*s,0,0,7);ctx.fill();
      const img=IMG['fx_medbot'];
      if(ready(img)){
        const w=1.56*s, h=1.56*s;
        ctx.globalAlpha=dead?0.5:0.98;
        ctx.drawImage(img,x-w/2,cy-h*0.58,w,h);
        ctx.globalAlpha=1;
      }else{
        drawRobotBody(T,x,y,s,{kind:'medbot',dead:dead,face:o.face||1,
          moving:moving,base:base,accent:accent});
      }
      /* 侧灯：在线=呼吸绿灯，电量耗尽=琥珀慢闪 */
      const blink=exhausted?(0.35+0.35*Math.sin(T*4)):(0.55+0.35*Math.sin(T*3));
      ctx.fillStyle='rgba('+(exhausted?'212,176,112':'127,227,180')+','+blink.toFixed(2)+')';
      ctx.beginPath();ctx.arc(x+0.28*s,cy-0.10*s,0.045*s,0,7);ctx.fill();
      /* 治疗光束：悬停在伤员身边时持续拉住（不是读条瞬间才闪一下） */
      if(o.healing&&o.target){
        const tx=SX(o.target.x), ty=SY(o.target.y)-0.30*s;
        const sx0=x, sy0=cy+0.16*s;
        const flick=0.55+0.28*Math.sin(T*13);
        const bg=ctx.createLinearGradient(sx0,sy0,tx,ty);
        bg.addColorStop(0,'rgba(200,255,228,.78)');
        bg.addColorStop(1,'rgba(127,227,180,'+(0.20*flick).toFixed(2)+')');
        ctx.strokeStyle=bg;ctx.lineWidth=Math.max(2,0.085*s);ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(sx0,sy0);ctx.lineTo(tx,ty);ctx.stroke();
        for(let k=0;k<3;k++){
          const p=((T*1.7+k*0.33)%1);
          ctx.fillStyle='rgba(210,255,236,'+(0.5*(1-p)).toFixed(2)+')';
          ctx.beginPath();
          ctx.arc(sx0+(tx-sx0)*p,sy0+(ty-sy0)*p,0.055*s,0,7);ctx.fill();
        }
        ctx.strokeStyle='rgba(127,227,180,'+(0.34+0.34*Math.sin(T*9)).toFixed(2)+')';
        ctx.lineWidth=2;
        ctx.beginPath();ctx.ellipse(tx,ty+0.30*s,0.56*s,0.30*s,0,0,7);ctx.stroke();
      }
      ctx.restore();
    }
    /* 机器人标签的唯一文案源：保安拘留次数必须读 SEC_USES_MAX，不能再写死 3 */
    function botLabelText(f,dead){
      if(!dead&&G.botProtected&&G.botProtected[f.kind]){
        return f.label+' · 待机保护';
      }
      if(G.extMode==='escort'&&f.kind==='medbot'&&!dead){
        return f.label+' · 无限电量';
      }
      const left=G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft;
      const exhausted=f.kind==='medbot'&&!dead&&left<=0;
      const cd=f.kind==='medbot'&&!dead&&!exhausted&&(G.medbotCD||0)>0?Math.ceil(G.medbotCD):0;
      return f.label+(dead?' · 停摆':(exhausted?' · 电量耗尽':
        (f.kind==='medbot'?(cd?' · 冷却 '+cd+'s':' · 电量 '+left+'/'+MEDBOT_CHARGES):
          (f.kind==='secbot'?' · 拘留 '+((G.secbotUses||0))+'/'+SEC_USES_MAX:' · 在线'))));
    }
    function drawBotLabel(f,x,y,s,dead){
      const prot=!dead&&!!(G.botProtected&&G.botProtected[f.kind]);
      let text=botLabelText(f,dead);
      let isEscFriend=false, isEscEnemy=false;
      if(G.extMode==='escort'&&!dead&&(f.kind==='medbot'||f.kind==='secbot')){
        const isMeAmb=!!(!G.spectMode&&G.me&&G.me.alien);
        if(isMeAmb){ isEscEnemy=true; text='◆敌方 '+text; }
        else{ isEscFriend=true; text='◆护卫 '+text; }
      }
      const left=G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft;
      const exhausted=G.extMode!=='escort'&&f.kind==='medbot'&&!dead&&left<=0;
      ctx.font='600 9.5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      const sx=Math.round(x), ly=Math.round(y+0.62*s);
      const w=Math.ceil(ctx.measureText(text).width+10), h=13;
      const rx=Math.round(sx-w/2), ry=Math.round(ly-h/2);
      /* 医疗间地面偏亮，纯文字标签会糊进底图，加一层暗底保证可读 */
      ctx.fillStyle=(dead||exhausted)?'rgba(14,18,23,.65)':'rgba(17,21,28,.88)';
      ctx.beginPath();drawCutRect(ctx,rx,ry,w,h,3);ctx.fill();
      ctx.strokeStyle=prot?'rgba(212,168,98,.85)':(isEscFriend?'rgba(96,165,250,.75)':(isEscEnemy?'rgba(248,113,113,.75)':((dead||exhausted)?'rgba(190,160,100,.35)':'rgba(154,166,180,.42)')));
      ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle=prot?'#E0B66E':(isEscFriend?'#93C5FD':(isEscEnemy?'#FCA5A5':(dead?'rgba(170,180,195,.75)':(exhausted?'rgba(230,190,120,.9)':'rgba(229,231,235,.92)'))));
      ctx.fillText(text,sx,ly);
      /* 激活态机器人 2 格装甲条：区分受损 1/2 与击毁 0/2 */
      if(!dead&&!prot&&(f.kind==='medbot'||f.kind==='secbot')){
        const hpMax=(G.botHpMax&&G.botHpMax[f.kind])||((SKSanity.BOT&&(f.kind==='secbot'?SKSanity.BOT.secbotHp:SKSanity.BOT.medbotHp))||2);
        if(hpMax>=2){
          const hpRaw=(G.botHp&&G.botHp[f.kind]!=null)?G.botHp[f.kind]:hpMax;
          const hpCur=Math.max(0,Math.min(hpMax,hpRaw));
          const pipW=11,gap=2,totalW=hpMax*pipW+(hpMax-1)*gap,by=Math.round(y-1.36*s),bx=Math.round(sx-totalW/2);
          ctx.fillStyle='rgba(14,18,23,.82)';
          ctx.fillRect(bx-2,by-2,totalW+4,7);
          for(let i=0;i<hpMax;i++){
            ctx.fillStyle=i<hpCur?(hpCur===1?'#F59E0B':'#4ADE80'):'rgba(255,255,255,.16)';
            ctx.fillRect(bx+i*(pipW+gap),by,pipW,3);
          }
        }
      }
    }
    /* 设施：电闸 / 监控台 / 医疗无人机 / 保安机器人 / 拘留区 */
    function drawFacilities(T){
      const s=VIEW.s;
      for(const f of M.facility){
        /* 机器人按巡逻运行时坐标画，设施表里的 x/y 只是初始位 */
        const rp=(f.kind==='medbot'||f.kind==='secbot')?botPos(f.kind):null;
        const x=SX(rp?rp.x:f.x),y=SY(rp?rp.y:f.y);
        if(f.kind==='breaker')drawFacBreaker(f,x,y,s,T);
        else if(f.kind==='monitor')drawFacMonitor(f,x,y,s,T);
        else if(f.kind==='supply')drawFacSupply(f,x,y,s,T);
        else if(f.kind==='medbot')drawFacMedbot(f,x,y,s,T);
        else if(f.kind==='secbot')drawFacSecbot(f,x,y,s,T);
      }
      /* 拘留区：保安机器人旁边的红色虚线角笼 */
      const jail=secJail();
      if(jail){
        const jx=SX(jail[0]),jy=SY(jail[1]);
        const busy=G.agents.some(a=>a.detained&&a.alive);
        ctx.save();
        ctx.setLineDash([4,3]);
        ctx.strokeStyle=busy?'rgba(255,107,97,.6)':'rgba(120,136,154,.22)';
        ctx.lineWidth=1.2;
        ctx.beginPath();ctx.ellipse(jx,jy,0.52*s,0.34*s,0,0,7);ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle=busy?'rgba(255,150,140,.75)':'rgba(120,136,154,.35)';
        ctx.font='500 9px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText('拘留区',jx,jy-0.5*s);
        ctx.restore();
      }
    }
    /* 电闸柜：手柄、状态灯与拉闸进度（drawFacilities 拆分第二批） */
    function drawFacBreaker(f,x,y,s,T){
        if(f.kind==='breaker'){
          const off=G.lightState===2;
          /* 电闸优化：柜体 + 危险色边框 + 大拉杆（角度随供电状态平滑过渡）+
             状态灯 + 拉闸进度环。6 秒重拉闸时进度环变成橙红并带电流抖动。 */
          const pull=breakerPuller();
          const lever=off?1:0;
          BREAKER_LEVER+= (lever-BREAKER_LEVER)*Math.min(1,0.16);
          const ang=-0.62+BREAKER_LEVER*1.22;
          ctx.save();ctx.translate(x,y);
          /* 柜体本体交给底图（2026-10-31 改）：
             tools/blender-ship.py 的 breaker 分支早就烘了柜体 + 门板 + 拉杆 + LED 灯带 +
             线管 + 地面框，面板材质换成 SDXL 的 facility-panel.png。Canvas 只画玩法状态层
             —— 断电冷光、供电状态灯、拉闸进度环、重闸电弧。以前这里再画一台柜子（或叠一张
             SDXL 精灵），会跟底图那台叠成两台设备，玩家看到的就是「突兀」。 */
          if(off){
            const g0=ctx.createRadialGradient(0,0,0,0,0,1.05*s);
            g0.addColorStop(0,'rgba(70,150,190,.28)');
            g0.addColorStop(1,'rgba(70,150,190,0)');
            ctx.fillStyle=g0;ctx.beginPath();ctx.arc(0,0,1.05*s,0,7);ctx.fill();
          }
          const blink=off?(0.50+0.35*Math.sin(T*6)):(0.60+0.30*Math.sin(T*2.2));
          /* 状态层落在闸组台面上：锚点是闸组前缘（贴家具），柜体在锚点 +y 方向 */
          ctx.fillStyle=(off?'rgba(212,168,98,':'rgba(143,168,107,')+blink.toFixed(2)+')';
          ctx.beginPath();ctx.arc(-0.46*s,0.55*s,0.085*s,0,7);ctx.fill();
          ctx.fillStyle='rgba(205,216,230,.90)';
          ctx.font='600 '+Math.max(8,0.17*s).toFixed(1)+'px system-ui';
          ctx.textAlign='left';ctx.textBaseline='middle';
          ctx.fillText(off?'断电':'供电',-0.32*s,0.55*s);
          /* 拉闸进度环 */
          if(pull&&pull.p>0){
            const hot=pull.heavy;
            ctx.strokeStyle=hot?'rgba(255,150,60,.92)':'rgba(212,168,98,.92)';
            ctx.lineWidth=3;ctx.lineCap='round';
            ctx.beginPath();ctx.arc(0,0,0.86*s,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,pull.p));
            ctx.stroke();
            if(hot){
              for(let k=0;k<3;k++){
                const aa=T*9+k*2.1, rr=0.62*s+Math.sin(T*13+k)*0.06*s;
                ctx.strokeStyle='rgba(255,214,140,'+(0.35+0.35*Math.sin(T*17+k)).toFixed(2)+')';
                ctx.lineWidth=1.4;
                ctx.beginPath();
                ctx.moveTo(Math.cos(aa)*rr,Math.sin(aa)*rr);
                ctx.lineTo(Math.cos(aa+0.5)*rr*1.12,Math.sin(aa+0.5)*rr*1.12);
                ctx.stroke();
              }
            }
          }
          drawIcon('bolt',off?'#E0B66E':'#D4A862',0.40*s,0.60*s,0.30*s,0);
          ctx.restore();
        }
    }

    /* 监控台：屏幕阵与信号状态（drawFacilities 拆分第二批） */
    function drawFacMonitor(f,x,y,s,T){
        if(f.kind==='monitor'){
          const cut=G.lightState===2;
          ctx.save();ctx.translate(x,y);
          /* 监控台本体同样交给底图（2026-10-31 改）：监控室的 screenwall（多屏拼接墙）、
             console（主控台）、servercab（备份机柜）都是 Blender 模型，屏幕内容用 SDXL 的
             facility-screen.png。Canvas 只画「这台还能不能调画面」的读数：在线呼吸灯 /
             断线红点 + 一层屏光。以前这里再叠一张屏幕精灵，等于墙上多出一台设备。 */
          if(!cut){
            const gg=ctx.createRadialGradient(0,-0.62*s,0,0,-0.62*s,1.15*s);
            gg.addColorStop(0,'rgba(95,224,168,.18)');
            gg.addColorStop(1,'rgba(95,224,168,0)');
            ctx.fillStyle=gg;ctx.beginPath();ctx.arc(0,-0.62*s,1.15*s,0,7);ctx.fill();
          }else{
            const gr=ctx.createRadialGradient(0,-0.62*s,0,0,-0.62*s,0.95*s);
            gr.addColorStop(0,'rgba(190,60,50,.22)');
            gr.addColorStop(1,'rgba(190,60,50,0)');
            ctx.fillStyle=gr;ctx.beginPath();ctx.arc(0,-0.62*s,0.95*s,0,7);ctx.fill();
          }
          const mblink=cut?(0.55+0.35*Math.sin(T*8)):(0.45+0.30*Math.sin(T*2.6));
          ctx.fillStyle=cut?('rgba(255,107,97,'+mblink.toFixed(2)+')')
            :('rgba(95,224,168,'+mblink.toFixed(2)+')');
          ctx.beginPath();ctx.arc(0,-0.92*s,0.075*s,0,7);ctx.fill();
          ctx.restore();
        }
    }

    /* 补给点：弹药 / 医疗两型箱体与余量提示（drawFacilities 拆分第二批） */
    function drawFacSupply(f,x,y,s,T){
        if(f.kind==='supply'){
          /* ---- 补给站（2026-11-01 改 Blender 渲染）----
             旧实现是 Canvas 手画的圆角矩形 + 居中图标 + 上方 9px 文字：
             在 12° 俯角的烘焙底图上，它就是一张贴在地上的 UI 按钮 ——
             没有顶面、没有厚度、不受光，和旁边的货箱病床完全不是一套画法。
             现在本体来自 tools/blender-fx.py：SDXL 材质 + 与底图**同一台相机、
             同一套三点光、同一套 AgX 色彩管理**，所以它和底图是一张照片里的东西。
             这里只留状态层（可兑换虚线环 + 深色药丸标签），不再画本体。 */
          const ammo=f.item==='ammo';
          const im=IMG[ammo?'fx_supply_ammo':'fx_supply_med'];
          const gw=1.62*s;
          const me0=G.me||null;
          const cd=supplyCoolLeft(f.item);
          const ready0=!G.spectMode&&!!me0&&cd<=0&&(me0.qual|0)>0&&
            (ammo?(me0.bullet|0)<1:(me0.medkit|0)<1);
          if(ready(im)){
            /* 接地投影 + 暗调环境光融合，避免补给箱像亮贴纸一样浮在暗甲板上 */
            ctx.save();
            const sh=ctx.createRadialGradient(x,y+0.14*s,0.08*s,x,y+0.14*s,0.78*s);
            sh.addColorStop(0,'rgba(3,6,10,.68)');
            sh.addColorStop(0.6,'rgba(3,6,10,.34)');
            sh.addColorStop(1,'rgba(3,6,10,0)');
            ctx.fillStyle=sh;
            ctx.beginPath();ctx.ellipse(x,y+0.14*s,0.78*s,0.44*s,0,0,7);ctx.fill();
            if(cd>0){
              ctx.globalAlpha=0.68;
            }
            ctx.drawImage(im,x-gw/2,y-gw/2-0.06*s,gw,gw);
            ctx.restore();
          }else{
            /* 冷启动兜底：贴图还没加载完时给一个最小可读的占位，不要留空 */
            ctx.fillStyle='rgba(14,18,23,.9)';
            ctx.strokeStyle=ammo?'#B88B4A':'#5A6675';ctx.lineWidth=1.5;
            ctx.beginPath();drawCutRect(ctx,x-0.54*s,y-0.48*s,1.08*s,0.82*s,3);ctx.fill();ctx.stroke();
          }
          if(ready0){
            ctx.save();
            ctx.strokeStyle=(ammo?'rgba(212,168,98,':'rgba(143,168,107,')+
              (0.34+0.20*Math.sin(T*3.2)).toFixed(2)+')';
            ctx.lineWidth=Math.max(1.2,0.030*s);
            ctx.setLineDash([0.15*s,0.12*s]);ctx.lineDashOffset=-T*0.9*s;
            ctx.beginPath();ctx.ellipse(x,y,0.78*s,0.56*s,0,0,7);ctx.stroke();
            ctx.restore();
          }
          const lbl=cd>0?(f.label+' · 冷却 '+Math.ceil(cd)+'s'):f.label;
          ctx.font='500 9.5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          const tw0=ctx.measureText(lbl).width+10, th0=13;
          ctx.fillStyle='rgba(14,18,23,.85)';
          ctx.fillRect(x-tw0/2,y+0.62*s-th0/2,tw0,th0);
          ctx.fillStyle=cd>0?'rgba(180,190,205,.88)':(ammo?'rgba(224,182,110,.94)':'rgba(212,224,184,.94)');
          ctx.fillText(lbl,x,y+0.62*s+0.5);
        }
    }

    /* 医疗无人机：机体、旋翼与救治状态（drawFacilities 拆分第二批） */
    function drawFacMedbot(f,x,y,s,T){
        if(f.kind==='medbot'){
          const dead=!!G.medbotDead;
          const prot=!dead&&!!(G.botProtected&&G.botProtected.medbot);
          const left=G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft;
          const exhausted=G.extMode!=='escort'&&!dead&&left<=0;
          const b=G.bots&&G.bots.medbot;
          ctx.save();
          if(!dead&&!exhausted&&!prot){
            /* 覆盖范围显化：整间医疗间（呼吸虚线沿房间轮廓）。
               改成无人机后不再有「以机器人为圆心的 6 格圆」——它会自己飞过去，
               玩家只要记住一条规则：人落在医疗间里就有人来救。 */
            const mr=M.rooms.find(r=>r.id==='med');
            if(mr){
              ctx.beginPath();
              mr.poly.forEach((p,i)=>i?ctx.lineTo(SX(p[0]),SY(p[1])):ctx.moveTo(SX(p[0]),SY(p[1])));
              ctx.closePath();
              ctx.fillStyle='rgba(63,191,140,.045)';ctx.fill();
              ctx.setLineDash([0.22*s,0.26*s]);ctx.lineDashOffset=-T*10;
              ctx.strokeStyle='rgba(127,227,180,'+(0.34+0.16*Math.sin(T*2.2)).toFixed(2)+')';
              ctx.lineWidth=1.6;ctx.stroke();
              ctx.setLineDash([]);
            }
          }
          drawMedDrone(T,x,y,s,{dead:dead,exhausted:exhausted,
            face:b?b.face:1,moving:!!(b&&b.moving),healing:!!(b&&b.healing),
            target:G.medbotTarget!=null?G.agents[G.medbotTarget]:null});
          if(G.medbotT>0&&!dead&&!exhausted){
            /* 治疗进度环：贴合地面行走机身，按 MEDBOT_HEAL_TIME 走满才拉起 */
            const p=Math.min(1,G.medbotT/MEDBOT_HEAL_TIME);
            ctx.strokeStyle='rgba(200,255,228,.26)';ctx.lineWidth=1.6;
            ctx.beginPath();ctx.arc(x,y-0.22*s,0.66*s,0,7);ctx.stroke();
            ctx.strokeStyle='rgba(127,227,180,'+(0.42+0.34*Math.sin(T*10)).toFixed(2)+')';
            ctx.lineWidth=2.8;ctx.lineCap='round';
            ctx.beginPath();ctx.arc(x,y-0.22*s,0.66*s,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
          }else if((G.medbotCD||0)>0&&!dead&&!exhausted){
            /* 10 秒救援冷却环：琥珀色倒计时弧，提示机器人正在冷却 */
            const p=Math.min(1,G.medbotCD/MEDBOT_COOLDOWN);
            ctx.strokeStyle='rgba(240,198,116,.22)';ctx.lineWidth=1.4;
            ctx.beginPath();ctx.arc(x,y-0.22*s,0.62*s,0,7);ctx.stroke();
            ctx.strokeStyle='rgba(240,198,116,.85)';
            ctx.lineWidth=2.4;ctx.lineCap='round';
            ctx.beginPath();ctx.arc(x,y-0.22*s,0.62*s,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
          }
          if(prot){
            ctx.save();
            ctx.strokeStyle='rgba(56,189,248,'+(0.52+0.25*Math.sin(T*3.2)).toFixed(2)+')';
            ctx.fillStyle='rgba(56,189,248,.09)';
            ctx.lineWidth=2;ctx.setLineDash([5,4]);
            ctx.beginPath();ctx.arc(x,y-0.30*s,0.78*s,0,7);ctx.fill();ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
          drawBotLabel(f,x,y,s,dead);
          ctx.restore();
        }
    }

    /* 保安机器人：机体、巡逻朝向、拘留状态与名牌（drawFacilities 拆分第二批） */
    function drawFacSecbot(f,x,y,s,T){
        if(f.kind==='secbot'){
          const dead=!!G.secbotDead;
          const prot=!dead&&!!(G.botProtected&&G.botProtected.secbot);
          const used=!!G.secbotUsed;
          const b=G.bots&&G.bots.secbot;
          ctx.save();
          if(!dead&&!prot){
            const scan=T*0.9;
            const fa=b&&Number.isFinite(b.ang)?b.ang:0;
            const bx=b?b.x:f.x, by=b?b.y:f.y;
            /* 观察范围显化（缓存多边形避免每帧 888 次 losWalls 导致掉帧） */
            const N=24;
            let cone=b&&b._conePts;
            const cKey=b?b._coneKey:null;
            if(!cone||!cKey||Math.hypot(bx-cKey[0],by-cKey[1])>0.15||Math.abs(fa-cKey[2])>0.05){
              cone=[];
              for(let i=0;i<=N;i++){
                const ang=(fa-SEC_ARC)+(SEC_ARC*2)*i/N;
                let t=SEC_RANGE;
                for(let st=0.5;st<=SEC_RANGE;st+=0.5){
                  const px=bx+Math.cos(ang)*st, py=by+Math.sin(ang)*st;
                  if(!losWalls(bx,by,px,py)){t=st;break;}
                }
                cone.push([bx+Math.cos(ang)*t,by+Math.sin(ang)*t]);
              }
              if(b){b._conePts=cone;b._coneKey=[bx,by,fa];}
            }
            ctx.save();
            ctx.beginPath();ctx.moveTo(x,y);
            for(let i=0;i<cone.length;i++){
              ctx.lineTo(SX(cone[i][0]),SY(cone[i][1]));
            }
            ctx.closePath();
            ctx.fillStyle='rgba(255,107,97,.05)';ctx.fill();
            ctx.strokeStyle='rgba(255,107,97,.30)';ctx.lineWidth=1.4;ctx.stroke();
            ctx.save();ctx.clip();
            ctx.strokeStyle='rgba(255,107,97,.38)';ctx.lineWidth=1.8;
            ctx.beginPath();ctx.arc(x,y,SEC_RANGE*s*0.72,scan-0.34,scan+0.34);ctx.stroke();
            ctx.beginPath();ctx.arc(x,y,SEC_RANGE*s*0.72,scan+Math.PI-0.34,scan+Math.PI+0.34);ctx.stroke();
            ctx.restore();
            ctx.restore();
            if(G.secbotT>0){
              ctx.strokeStyle='rgba(255,107,97,'+(0.5+0.4*Math.sin(T*16)).toFixed(2)+')';ctx.lineWidth=2.6;
              ctx.beginPath();ctx.arc(x,y-0.55*s,(1.1+0.8*(1.6-G.secbotT))*s,0,7);ctx.stroke();
            }
          }
          /* 已擒拿过的当晚转琥珀色，保留原有"本夜用过"的信息。
             机体优先用 SDXL 出的 2.5D 贴图（站立 3/4 视角，与 crew 立绘同一套语言） */
          const simg=IMG['fx_secbot'];
          if(ready(simg)){
            const w=1.05*s, h=1.50*s;
            ctx.globalAlpha=dead?0.42:0.98;
            ctx.drawImage(simg,x-w/2,y-h*0.93,w,h);
            ctx.globalAlpha=1;
            if(dead){
              /* 停摆：机身压暗 + 一道斜向裂纹提示，避免和在线状态混淆 */
              ctx.strokeStyle='rgba(150,160,175,.55)';ctx.lineWidth=1.4;
              ctx.beginPath();ctx.moveTo(x-0.26*s,y-0.35*s);ctx.lineTo(x+0.24*s,y-1.02*s);ctx.stroke();
            }
            if(used&&!dead){
              ctx.fillStyle='rgba(201,164,107,.85)';
              ctx.beginPath();ctx.arc(x+0.30*s,y-1.18*s,0.07*s,0,7);ctx.fill();
            }
          }else{
            drawRobotBody(T,x,y,s,{kind:'secbot',dead:dead,face:b?b.face:1,
              moving:!!(b&&b.moving),base:used?'#8A6A45':'#FF6B61',
              accent:used?'#C9A46B':'#FFB4A8'});
          }
          if(prot){
            ctx.save();
            ctx.strokeStyle='rgba(56,189,248,'+(0.52+0.25*Math.sin(T*3.2)).toFixed(2)+')';
            ctx.fillStyle='rgba(56,189,248,.09)';
            ctx.lineWidth=2;ctx.setLineDash([5,4]);
            ctx.beginPath();ctx.arc(x,y-0.55*s,0.88*s,0,7);ctx.fill();ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
          if(G.secCatch&&!dead){
            const cd=G.secCatch, tgt=G.agents[cd.i];
            if(tgt){
              const tx=SX(tgt.x),ty=SY(tgt.y);
              ctx.strokeStyle='rgba(255,107,97,'+(0.55+0.3*Math.sin(T*14)).toFixed(2)+')';
              ctx.lineWidth=2;ctx.setLineDash([5,3]);
              ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke();ctx.setLineDash([]);
              ctx.strokeStyle='rgba(255,180,170,.85)';ctx.lineWidth=1.5;
              ctx.beginPath();ctx.arc(tx,ty,1.15*s,0,7);ctx.stroke();
              ctx.fillStyle='rgba(255,190,180,.9)';ctx.font='600 9px system-ui';ctx.textAlign='center';
              ctx.fillText(cd.phase==='chase'?'追捕':'压制',tx,ty-1.5*s);
            }
          }
          drawBotLabel(f,x,y,s,dead);
          ctx.restore();
        }
    }

    /* 地道口：菱形格栅 + 呼吸光环。
       形状语言全船统一（菱形 + 三道格栅 + 呼吸环），配色跟随所在舱室的主题色，
       这样食堂口是暖金、医疗口是冷青、引擎口是橙红，看起来长在房间里而不是贴上去的。
       颜色值与 tools/blender-ship.py 的 ROOM_THEME[].mark 对齐。 */
    /* 方案 A 第四批：ROW / PIPE_TINT 真源在 js/t2/space.js#SKT2Space；PIPE_TINT 本文件不再定义。 */
    function drawPipes(T){      const s=VIEW.s;
      for(const q of M.pipes){
        const x=SX(q.x),y=SY(q.y);
        const tint=pipeTint(q.room);
        /* 写实通风口精灵（千问贴图 + Blender 渲染，边圈已按舱室染色）。 */
        const im=IMG['pipe_'+q.room], size=1.9*s;
        if(ready(im)){
          ctx.drawImage(im,x-size/2,y-size/2,size,size);
        }else{
          ctx.fillStyle='rgba(14,18,23,.96)';
          ctx.strokeStyle=tint.a('.85');ctx.lineWidth=1.4;
          ctx.beginPath();drawCutRect(ctx,x-0.75*s,y-0.55*s,1.5*s,1.1*s,3);ctx.fill();ctx.stroke();
        }
        /* 地道口指示灯：灯座 + 热芯 + 暖黄光晕，慢呼吸闪烁；不用大色框。 */
        const lx=x+0.62*s, ly=y-0.46*s;
        const pulse=Math.pow(0.5+0.5*Math.sin(T*3.6+(q.x+q.y)*0.17),2.2);
        const glowA=0.22+0.78*pulse;
        ctx.save();
        ctx.globalCompositeOperation='lighter';
        const glow=ctx.createRadialGradient(lx,ly,0,lx,ly,0.62*s);
        glow.addColorStop(0,'rgba(255,242,196,'+(0.82*glowA).toFixed(3)+')');
        glow.addColorStop(0.28,'rgba(255,190,96,'+(0.38*glowA).toFixed(3)+')');
        glow.addColorStop(1,'rgba(255,146,40,0)');
        ctx.fillStyle=glow;
        ctx.beginPath();ctx.arc(lx,ly,0.62*s,0,7);ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.fillStyle='rgba(12,12,10,.92)';
        ctx.beginPath();ctx.arc(lx,ly,0.14*s,0,7);ctx.fill();
        ctx.strokeStyle='rgba(255,198,108,'+(0.55+0.35*pulse).toFixed(3)+')';
        ctx.lineWidth=Math.max(1,0.016*s);
        ctx.stroke();
        ctx.fillStyle='rgba(255,246,214,'+(0.55+0.45*pulse).toFixed(3)+')';
        ctx.beginPath();ctx.arc(lx-0.015*s,ly-0.015*s,0.055*s,0,7);ctx.fill();
        ctx.restore();
        /* 2026-11-10：不再画彩色脉冲外框（用户否决"突兀色框"）；精灵已按舱室地板色调分级。 */
      }
    }
    /* 圆桌上的物资申请单：有待领时显示金色单据与脉冲环 */
    function drawReqTable(T){
      const t=roundTableCover(); if(!t)return;
      const x=SX(t.x+t.w/2), y=SY(t.y+t.h/2);
      const pend=G.me.qualPending||0, s=VIEW.s;
      const a=pend?0.55+0.25*Math.sin(T*4.5):0.24;
      ctx.save();ctx.translate(x,y-0.08*s);
      ctx.globalAlpha=pend?1:0.55;
      ctx.fillStyle='rgba(240,198,116,.92)';
      ctx.fillRect(-0.12*s,-0.17*s,0.24*s,0.32*s);
      ctx.strokeStyle='rgba(255,244,210,.95)';ctx.lineWidth=1;
      ctx.strokeRect(-0.12*s,-0.17*s,0.24*s,0.32*s);
      ctx.strokeStyle='rgba(90,66,20,.8)';ctx.lineWidth=.8;
      for(let i=0;i<3;i++){
        ctx.beginPath();ctx.moveTo(-0.07*s,(-0.09+i*0.075)*s);ctx.lineTo(0.07*s,(-0.09+i*0.075)*s);ctx.stroke();
      }
      if(pend){
        ctx.strokeStyle='rgba(240,198,116,'+a.toFixed(2)+')';ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(0,0,0.48*s,0,7);ctx.stroke();
        const meNearReq=!G.spectMode&&G.me&&G.me.alive&&!G.me.downed&&
          Math.hypot(G.me.x-(t.x+t.w/2),G.me.y-(t.y+t.h/2))<2.3;
        if(!meNearReq){
          ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          const label='物资申请单 · 待领 '+pend;
          const w=Math.ceil(ctx.measureText(label).width+14), ly=Math.round(-0.76*s);
          const rx=Math.round(-w/2);
          ctx.fillStyle='rgba(30,22,6,.90)';
          ctx.beginPath();drawCutRect(ctx,rx,ly-9,w,18,3);ctx.fill();
          ctx.strokeStyle='rgba(212,168,98,.75)';ctx.lineWidth=1;ctx.stroke();
          ctx.fillStyle='#FFE8B0';ctx.fillText(label,0,ly);
        }
      }
      ctx.restore();
    }
    /* 自动门：横向门用立式双开门板，纵向门用贴地滑轨；无人闭合、有人靠近滑开。 */
    /* 自动门：2.5D 只画「门的顶面」。
       相机固定从北侧俯视，立式门板会露出一整块正立面、从上下两侧看还不一样；
       这里统一成一块被抬到墙顶高度的薄板（两块门板左右滑开），
       横门 / 竖门只是旋转 90°，看上去始终是"门的最上面那一层"。 */
    function drawDoors(T){
      if(!G||!G.doors)return;
      const s=VIEW.s, im=IMG['door'], readyIm=ready(im);
      const LIFT=0.24*s;              /* 与墙顶在 12° 俯视下的屏幕位移对齐 */
      for(const d of G.doors){
        const cx=SX(d.x), cy=SY(d.y), open=d.open;
        const len=d.w*s, dep=0.40*s;
        /* 断电/破坏安检：门在有人等待时显示 2.5 秒红色扫描 */
        const scanActive=doorScanRule(d);
        const scanT=scanActive?
          Math.max(0,Math.min(DOOR_SCAN_TIME,d.scanT||0)):0;
        const scanning=scanT>0&&scanT<DOOR_SCAN_TIME;
        const locked=scanActive&&scanT<DOOR_SCAN_TIME;
        /* 地面滑轨 / 门槛：贴地，给"这里能过去"的方向感 */
        ctx.save();
        ctx.translate(cx,cy);
        if(!d.horiz)ctx.rotate(Math.PI/2);
        ctx.fillStyle='rgba(6,9,13,.55)';
        ctx.fillRect(-len/2-0.06*s,-dep/2,len+0.12*s,dep);
        ctx.fillStyle='rgba(255,176,32,.10)';
        ctx.fillRect(-len/2,-dep/2+0.5,len,Math.max(1,0.02*s));
        ctx.restore();
        /* 门顶面 */
        ctx.save();
        ctx.translate(cx,cy-LIFT);
        if(!d.horiz)ctx.rotate(Math.PI/2);
        /* 侧面厚度：只留 2px 暗边，不画正立面 */
        ctx.fillStyle='rgba(0,0,0,.55)';
        ctx.fillRect(-len/2,-dep/2+2,len,dep);
        ctx.fillStyle='rgba(24,31,40,.98)';
        ctx.fillRect(-len/2,-dep/2,len,dep);
        ctx.strokeStyle='rgba(120,140,160,.38)';ctx.lineWidth=1;
        ctx.strokeRect(-len/2,-dep/2,len,dep);
        ctx.save();
        ctx.beginPath();ctx.rect(-len/2+1,-dep/2+1,len-2,dep-2);ctx.clip();
        const slide=open*(len/2+0.04*s), alpha=1-open*0.55;
        if(readyIm){
          const sw=im.naturalWidth/2, sh=im.naturalHeight;
          ctx.globalAlpha=alpha;
          ctx.drawImage(im,0,0,sw,sh,-len/2-slide,-dep/2,len/2,dep);
          ctx.drawImage(im,sw,0,sw,sh,slide,-dep/2,len/2,dep);
          ctx.globalAlpha=1;
        }else{
          ctx.fillStyle='#4A5563';
          ctx.fillRect(-len/2-slide,-dep/2,len/2,dep);
          ctx.fillRect(slide,-dep/2,len/2,dep);
        }
        if(open<0.5){
          ctx.strokeStyle='rgba(255,170,90,'+(0.45+0.25*Math.sin(T*5+d.x)).toFixed(2)+')';
          ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(0,-dep/2+1);ctx.lineTo(0,dep/2-1);ctx.stroke();
        }
        ctx.restore();
        if(scanning){
          /* 2 秒红色安检扫描：一条亮线沿门板从左扫到右 + 红色脉冲底 */
          const sx=-len/2+len*(scanT/DOOR_SCAN_TIME);
          ctx.save();
          ctx.beginPath();ctx.rect(-len/2,-dep/2,len,dep);ctx.clip();
          ctx.fillStyle='rgba(255,44,34,'+(0.13+0.09*(0.5+0.5*Math.sin(T*18))).toFixed(2)+')';
          ctx.fillRect(-len/2,-dep/2,len,dep);
          const sg=ctx.createLinearGradient(sx-0.12*s,0,sx+0.12*s,0);
          sg.addColorStop(0,'rgba(255,40,30,0)');
          sg.addColorStop(0.5,'rgba(255,96,72,.95)');
          sg.addColorStop(1,'rgba(255,40,30,0)');
          ctx.fillStyle=sg;ctx.fillRect(sx-0.12*s,-dep/2,0.24*s,dep);
          ctx.strokeStyle='rgba(255,150,130,.95)';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.moveTo(sx,-dep/2);ctx.lineTo(sx,dep/2);ctx.stroke();
          ctx.restore();
        }
        /* 顶面高光 + 状态灯：从哪一侧看都一样 */
        ctx.strokeStyle='rgba(200,225,245,.34)';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(-len/2,-dep/2+0.5);ctx.lineTo(len/2,-dep/2+0.5);ctx.stroke();
        ctx.fillStyle=locked?'rgba(255,80,64,.98)':
          (open>0.55?'rgba(143,168,107,.95)':'rgba(255,107,97,.95)');
        ctx.beginPath();ctx.arc(len/2-0.08*s,0,Math.max(1.6,0.045*s),0,7);ctx.fill();
        if(locked){
          ctx.strokeStyle='rgba(255,90,70,.85)';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.arc(len/2-0.08*s,0,Math.max(2.4,0.085*s),0,7);ctx.stroke();
        }
        ctx.restore();
      }
    }
    /* 声纹：多个声音同时出现时画多圈涟漪，穿墙可见（雾之上） */
    const WAVE_COL={step:'203,218,234',knife:'255,107,97',shot:'255,192,97',
      drag:'224,169,75',power:'212,168,98',pipe:'168,150,255',robot:'255,138,101',
      /* 医疗无人机救援：橄榄铜，与 robot 的橙红（故障/停摆）分开。 */
      medbot:'143,168,107',alarm:'255,107,97'};
    function drawWaves(d){
      if(!G||!G.waves.length)return;
      const s=VIEW.s;
      for(const w of G.waves){
        w.t=(w.t||0)+d;
        if(w.t>=w.dur)continue;
        const p=Math.max(0,Math.min(1,w.t/w.dur));
        const a=Math.min(1,(1-p)*(w.str==null?0.85:Math.max(0.38,w.str)));
        const col=w.self?'240,198,116':(WAVE_COL[w.kind]||WAVE_COL.step);
        const r=(0.30+1.90*p)*s;
        ctx.save();
        if(w.self)ctx.setLineDash([5,4]);
        ctx.shadowColor='rgba('+col+',0.42)';
        ctx.shadowBlur=w.self?3:4;
        ctx.strokeStyle='rgba('+col+','+((w.self?0.72:0.74)*a).toFixed(2)+')';
        ctx.lineWidth=w.self?(1.7+0.8*(1-p)):(1.6+1.4*(1-p));
        ctx.beginPath();ctx.ellipse(SX(w.x),SY(w.y),r,r*0.6,0,0,7);ctx.stroke();
        if(p>0.20){
          const r2=(0.14+1.40*(p-0.20))*s;
          ctx.strokeStyle='rgba('+col+','+(0.44*a).toFixed(2)+')';
          ctx.lineWidth=1.1;
          ctx.beginPath();ctx.ellipse(SX(w.x),SY(w.y),r2,r2*0.6,0,0,7);ctx.stroke();
        }
        ctx.restore();
        const dot=Math.max(0,(w.self?2.4:4.4)*(1-p));
        if(dot>0.4){
          ctx.fillStyle='rgba('+col+','+((w.self?0.62:0.86)*a).toFixed(2)+')';
          ctx.beginPath();ctx.arc(SX(w.x),SY(w.y),dot,0,7);ctx.fill();
        }
      }
      G.waves=G.waves.filter(w=>w.t<w.dur);
    }
    /* 全船监控：4×3 实时画面（10 个舱室；底图裁切 + 在场人员点位），断电时整屏雪花 */
    function drawCams(T){
      const c=document.getElementById('camcv');
      if(!c)return;
      const g=c.getContext('2d');
      const W=c.width,H=c.height,pad=8,head=17;
      g.clearRect(0,0,W,H);
      g.fillStyle='#04070B';g.fillRect(0,0,W,H);
      const cols=4, rows=Math.ceil(M.rooms.length/cols);
      const tw=(W-pad*(cols+1))/cols, th=(H-pad*(rows+1))/rows;
      const base=rtImg('base'), bReady=mapReady(base);
      const isc=base?(base.naturalWidth||base.width)/M.bounds.w:48;
      const cut=G.lightState===2;
      const rooms=M.rooms;
      rooms.forEach((r,n)=>{
        const cx=pad+(n%cols)*(tw+pad), cy=pad+Math.floor(n/cols)*(th+pad);
        const bodyY=cy+head, bodyH=th-head;
        g.save();
        g.beginPath();g.rect(cx,cy,tw,th);g.clip();
        g.fillStyle='#05090E';g.fillRect(cx,cy,tw,th);
        const inRoom=G.designMode?0:G.agents.filter(a=>a.alive&&!a.downed&&roomIdAt(a.x,a.y)===r.id).length;
        g.fillStyle='rgba(17,21,28,.96)';g.fillRect(cx,cy,tw,head);
        g.textBaseline='middle';
        g.font='600 10px system-ui';g.textAlign='left';
        g.fillStyle=cut?'#8C97A6':'#E5E7EB';g.fillText(r.name,cx+6,cy+head/2+0.5);
        g.font='500 9px system-ui';g.textAlign='right';
        g.fillStyle=cut?'#C9443A':'#D4A862';
        g.fillText(cut?'NO SIGNAL':(inRoom?'● '+inRoom+' 人':'● 无人'),cx+tw-6,cy+head/2+0.5);
        if(cut){
          for(let i=0;i<90;i++){
            const qx=cx+((i*97+Math.floor(T*37)*13)%Math.max(1,tw));
            const qy=bodyY+((i*53+Math.floor(T*29)*7)%Math.max(1,bodyH));
            g.fillStyle='rgba(190,210,225,'+(0.05+((i*7)%10)/28).toFixed(2)+')';
            g.fillRect(qx,qy,2,1);
          }
          g.fillStyle='rgba(255,107,97,.92)';g.font='600 13px system-ui';g.textAlign='center';
          g.fillText('信号中断 · 电闸断开',cx+tw/2,bodyY+bodyH/2);
        }else if(bReady){
          const pr=1.4;
          const srx=Math.max(0,(r.rect[0]-pr)*isc), sry=Math.max(0,(r.rect[1]-pr)*isc);
          const srw=(r.rect[2]+pr*2)*isc, srh=(r.rect[3]+pr*2)*isc;
          const k=Math.min(tw/srw,bodyH/srh);
          const dw=srw*k,dh=srh*k,dx=cx+(tw-dw)/2,dy=bodyY+(bodyH-dh)/2;
          g.drawImage(base,srx,sry,srw,srh,dx,dy,dw,dh);
          g.fillStyle=G.lit[r.id]?'rgba(8,20,26,.08)':'rgba(2,8,12,.50)';
          g.fillRect(dx,dy,dw,dh);
          g.fillStyle='rgba(74,226,168,.045)';g.fillRect(dx,dy,dw,dh);
          const wpx=isc*k;
          g.save();
          g.beginPath();g.rect(cx+2,bodyY+2,tw-4,bodyH-4);g.clip();
          if(!G.designMode)for(const a of G.agents){
            if(roomIdAt(a.x,a.y)!==r.id)continue;
            if(!a.alive&&a.bodyGone)continue;
            const ax=dx+(a.x-(r.rect[0]-pr))*wpx, ay=dy+(a.y-(r.rect[1]-pr))*wpx;
            if(ax<cx-2||ax>cx+tw+2||ay<bodyY-2||ay>cy+th+2)continue;
            const im=IMG['cr_'+((a.i%15)+1)];
            const cw=(im&&im.naturalWidth?im.naturalWidth/4:96),ch=(im&&im.naturalHeight?im.naturalHeight/5:160);
            const w=Math.max(5,wpx*1.25),h=w*ch/cw;
            if(!a.alive||a.downed){
              if(ready(im)){
                g.save();g.translate(ax,ay);g.rotate(-Math.PI/2);
                g.globalAlpha=a.alive?0.9:0.62;
                g.drawImage(im,0,2*ch,cw,ch,-w/2,-h/2,w,h);
                g.restore();g.globalAlpha=1;
              }else{
                g.strokeStyle=a.alive?'#FF8A80':'rgba(205,150,150,.72)';g.lineWidth=1.6;
                g.beginPath();g.moveTo(ax-3,ay-3);g.lineTo(ax+3,ay+3);
                g.moveTo(ax+3,ay-3);g.lineTo(ax-3,ay+3);g.stroke();
              }
              continue;
            }
            if(ready(im)){
              const row=ROW[a.dir]||2,fr=a.moving?(Math.floor(T*7)%4):0;
              g.drawImage(im,fr*cw,row*ch,cw,ch,ax-w/2,ay-h*0.86,w,h);
            }else{
              g.fillStyle=a===G.me?'#F0C674':'#DDE6F0';
              g.beginPath();g.arc(ax,ay,2.6,0,7);g.fill();
              g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=0.8;g.stroke();
            }
            if(a.detained){g.strokeStyle='#D4A862';g.lineWidth=1;g.beginPath();g.arc(ax,ay,4.6,0,7);g.stroke();}
          }
          g.restore();
          const sy=bodyY+((T*36)%Math.max(1,bodyH));
          g.fillStyle='rgba(120,230,190,.10)';g.fillRect(cx,sy,tw,1.2);
        }else{
          g.fillStyle='#8C97A6';g.font='600 12px system-ui';g.textAlign='center';
          g.fillText('画面载入中…',cx+tw/2,bodyY+bodyH/2);
        }
        g.strokeStyle=cut?'rgba(255,107,97,.35)':'rgba(90,170,220,.35)';
        g.lineWidth=1;g.strokeRect(cx+0.5,cy+0.5,tw-1,th-1);
        g.restore();
        if(!cut){
          g.fillStyle='rgba(255,90,80,'+(0.35+0.5*(0.5+0.5*Math.sin(T*4))).toFixed(2)+')';
          g.beginPath();g.arc(cx+tw-8,cy+th-8,2.4,0,7);g.fill();
        }
      });
      g.fillStyle='rgba(140,160,180,.6)';g.font='500 9px system-ui';
      g.textAlign='right';g.textBaseline='middle';
      g.fillText('CCTV · 只显示在场人员，不显示身份 · '+(cut?'OFFLINE':'LIVE'),W-pad,H-4);
    }

    function pill(text,x,y,accent,fg){
      ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      const sx=Math.round(x), sy=Math.round(y);
      const w=Math.ceil(ctx.measureText(text).width+16);
      const rx=Math.round(sx-w/2), ry=sy-10;
      ctx.fillStyle='rgba(17,21,28,.92)';
      ctx.beginPath();drawCutRect(ctx,rx,ry,w,20,4);ctx.fill();
      ctx.strokeStyle=accent||'rgba(184,139,74,.65)';ctx.lineWidth=1.2;ctx.stroke();
      ctx.fillStyle=fg||'#E5E7EB';ctx.fillText(text,sx,sy);
    }

    /* ---- 动作贴片：工具 / 武器 / 命中特效（纯视觉，不改判定） ---- */
    /* 开口扳手（维修专用）：手柄 + C 形开口头，开口朝 +X；原点在手柄末端，
       外层直接 rotate 就是「以握持点为轴拧动」。深色描边保证在暗房地板也读得清。 */
    function drawWrenchShape(len,fill,edge){
      const w=len*0.13;
      const grip=len*0.54, headR=len*0.26;
      ctx.lineCap='round';ctx.lineJoin='round';
      /* 手柄（先描深色粗线，再叠亮色细线 = 免费描边） */
      ctx.strokeStyle=edge;ctx.lineWidth=w*2.0;
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(grip,0);ctx.stroke();
      ctx.strokeStyle=fill;ctx.lineWidth=w;
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(grip,0);ctx.stroke();
      /* 开口头：缺口朝外，两段弧 + 两条直边 */
      const hx=grip+headR*0.55;
      ctx.strokeStyle=edge;ctx.lineWidth=w*2.0;
      ctx.beginPath();ctx.arc(hx,0,headR,0.32*Math.PI,1.68*Math.PI);ctx.stroke();
      ctx.strokeStyle=fill;ctx.lineWidth=w;
      ctx.beginPath();ctx.arc(hx,0,headR,0.32*Math.PI,1.68*Math.PI);ctx.stroke();
      /* 开口两侧的钳口短边 */
      ctx.strokeStyle=edge;ctx.lineWidth=w*1.7;
      for(const sgn of [-1,1]){
        ctx.beginPath();
        ctx.moveTo(hx+Math.cos(sgn*0.32*Math.PI)*headR,Math.sin(sgn*0.32*Math.PI)*headR);
        ctx.lineTo(hx+headR*1.28,Math.sin(sgn*0.30*Math.PI)*headR*0.86);
        ctx.stroke();
      }
      ctx.strokeStyle=fill;ctx.lineWidth=w*0.9;
      for(const sgn of [-1,1]){
        ctx.beginPath();
        ctx.moveTo(hx+Math.cos(sgn*0.32*Math.PI)*headR,Math.sin(sgn*0.32*Math.PI)*headR);
        ctx.lineTo(hx+headR*1.28,Math.sin(sgn*0.30*Math.PI)*headR*0.86);
        ctx.stroke();
      }
    }
    function drawIcon(icon,c,x,y,s,ang,lw){
      ctx.save();ctx.translate(x,y);ctx.rotate(ang||0);
      ctx.strokeStyle=c;ctx.fillStyle=c;ctx.lineWidth=lw||2;ctx.lineCap='round';ctx.lineJoin='round';
      if(icon==='wrench'){
        ctx.beginPath();ctx.moveTo(-s*0.48,s*0.48);ctx.lineTo(s*0.20,-s*0.16);ctx.stroke();
        ctx.beginPath();ctx.arc(s*0.34,-s*0.30,s*0.24,-0.9,2.0);ctx.stroke();
      }else if(icon==='cross'){
        /* 医疗补给：工业切角徽章底 + 立体十字 */
        ctx.fillStyle='rgba(17,21,28,.92)';
        ctx.beginPath();drawCutRect(ctx,-s*0.44,-s*0.44,s*0.88,s*0.88,s*0.18);ctx.fill();
        ctx.strokeStyle=c;ctx.lineWidth=Math.max(1.5,s*0.09);ctx.stroke();
        ctx.fillStyle=c;
        ctx.fillRect(-s*0.10,-s*0.30,s*0.20,s*0.60);
        ctx.fillRect(-s*0.30,-s*0.10,s*0.60,s*0.20);
      }else if(icon==='selfRevive'){
        /* 医疗包自救：深绿菱盾底 + 亮绿医疗十字 + 顶部自救脉冲弧，区别于施救双箭头与补给方标 */
        ctx.fillStyle='rgba(8,26,20,.92)';
        ctx.beginPath();ctx.arc(0,0,s*0.46,0,7);ctx.fill();
        ctx.strokeStyle=c;ctx.lineWidth=Math.max(1.5,s*0.09);ctx.stroke();
        ctx.fillStyle=c;
        ctx.fillRect(-s*0.08,-s*0.24,s*0.16,s*0.48);
        ctx.fillRect(-s*0.24,-s*0.08,s*0.48,s*0.16);
        ctx.beginPath();
        ctx.arc(0,0,s*0.34,-Math.PI*0.82,-Math.PI*0.18);
        ctx.strokeStyle='#B9F5DA';ctx.lineWidth=Math.max(1.3,s*0.08);ctx.stroke();
      }else if(icon==='revive'){
        /* 拉起队友：双向上升箭头 + 心率护盾底，与医疗包十字彻底区分 */
        ctx.fillStyle='rgba(10,24,20,.88)';
        ctx.beginPath();ctx.arc(0,0,s*0.46,0,7);ctx.fill();
        ctx.strokeStyle=c;ctx.lineWidth=Math.max(1.5,s*0.09);ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-s*0.24,s*0.02);ctx.lineTo(0,-s*0.24);ctx.lineTo(s*0.24,s*0.02);
        ctx.moveTo(-s*0.20,s*0.24);ctx.lineTo(0,s*0.02);ctx.lineTo(s*0.20,s*0.24);
        ctx.strokeStyle=c;ctx.lineWidth=Math.max(1.8,s*0.13);ctx.stroke();
      }else if(icon==='bullet'){
        /* 弹药补给：双联尖头步枪弹药徽章 */
        ctx.fillStyle='rgba(24,18,10,.90)';
        ctx.beginPath();drawCutRect(ctx,-s*0.44,-s*0.44,s*0.88,s*0.88,s*0.18);ctx.fill();
        ctx.strokeStyle=c;ctx.lineWidth=Math.max(1.5,s*0.09);ctx.stroke();
        for(const ox of [-s*0.14,s*0.14]){
          ctx.fillStyle=c;
          ctx.beginPath();
          ctx.moveTo(ox, -s*0.32);
          ctx.lineTo(ox+s*0.08, -s*0.14);
          ctx.lineTo(ox+s*0.08, s*0.26);
          ctx.lineTo(ox-s*0.08, s*0.26);
          ctx.lineTo(ox-s*0.08, -s*0.14);
          ctx.closePath();ctx.fill();
          ctx.fillRect(ox-s*0.10, s*0.27, s*0.20, s*0.06);
        }
      }else if(icon==='lens'){
        ctx.fillStyle='rgba(10,18,26,.88)';
        ctx.beginPath();ctx.arc(0,0,s*0.44,0,7);ctx.fill();
        ctx.strokeStyle=c;ctx.lineWidth=Math.max(1.5,s*0.08);ctx.stroke();
        ctx.beginPath();ctx.arc(-s*0.05,-s*0.05,s*0.20,0,7);ctx.stroke();
        ctx.beginPath();ctx.moveTo(s*0.10,s*0.10);ctx.lineTo(s*0.28,s*0.28);ctx.stroke();
      }else if(icon==='bolt'){
        ctx.beginPath();ctx.moveTo(-s*0.14,-s*0.48);ctx.lineTo(s*0.16,-s*0.06);ctx.lineTo(0,-s*0.06);
        ctx.lineTo(s*0.14,s*0.48);ctx.lineTo(-s*0.16,0);ctx.lineTo(0,0);ctx.closePath();ctx.fill();
      }
      ctx.restore();
    }
    function drawWork(a,T,ghost){
      const _aAlive=!!(a&&a.alive&&!a.downed);
      const x=SX(_aAlive?ixOf(a):a.x),y=SY(_aAlive?iyOf(a):a.y),st=workStyle(a);
      const total=(a._dur||1), rem=Math.max(0,a.doing), k=1-rem/total;
      ctx.save();
      if(ghost)ctx.globalAlpha=0.55;
      ctx.fillStyle=st.glow;
      ctx.beginPath();ctx.ellipse(x,y,1.5*VIEW.s,0.8*VIEW.s,0,0,7);ctx.fill();
      /* 脚下环形进度圈（暗底轨 + 发光进度弧；接近完成 ≥78% 时叠加呼吸脉冲与飞溅火星） */
      const nearDone=k>=0.78;
      const pulse=nearDone?(0.5+0.5*Math.sin(T*14)):0;
      const rr=1.02*VIEW.s;
      if(nearDone){
        ctx.save();
        ctx.strokeStyle=st.c;
        ctx.globalAlpha=(ghost?0.22:0.35)+0.35*pulse;
        ctx.lineWidth=2.4;
        ctx.beginPath();ctx.arc(x,y,rr+(0.12+0.10*pulse)*VIEW.s,0,7);ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle='rgba(6,10,16,.55)';ctx.lineWidth=6;
      ctx.beginPath();ctx.arc(x,y,rr,0,7);ctx.stroke();
      if(k>0.005){
        ctx.save();
        ctx.strokeStyle=nearDone?'#FFF3C4':st.c;ctx.lineWidth=nearDone?4.6:3.8;ctx.lineCap='round';
        ctx.beginPath();ctx.arc(x,y,rr,-Math.PI/2,-Math.PI/2+k*Math.PI*2);ctx.stroke();
        ctx.restore();
      }
      const aEnd=-Math.PI/2+k*Math.PI*2;
      const hx=x+Math.cos(aEnd)*rr, hy=y+Math.sin(aEnd)*rr;
      ctx.fillStyle='#FFFFFF';
      ctx.beginPath();ctx.arc(hx,hy,nearDone?(3.2+1.2*pulse):2.6,0,7);ctx.fill();
      if(nearDone&&!isMobRender){
        for(let sp=0;sp<3;sp++){
          const sa=aEnd+sp*2.1+T*9, sd=(4+6*((T*3+sp*0.33)%1));
          ctx.fillStyle=sp===0?'#FFFFFF':'#FFE58F';
          ctx.globalAlpha=ghost?0.4:0.85;
          ctx.beginPath();ctx.arc(hx+Math.cos(sa)*sd,hy+Math.sin(sa)*sd,1.8,0,7);ctx.fill();
        }
        ctx.globalAlpha=1;
      }

      /* 硬边工业钢/暗铜进度条（含嵌入式图标/补给贴图 + 硬边进度轨） */
      if(!ghost){
        const bw=Math.max(82,1.95*VIEW.s), bh=Math.max(20,0.44*VIEW.s);
        const bx=x-bw/2, by=y-1.66*VIEW.s-bh;
        const pad=3, iconSz=bh-pad*2;
        ctx.fillStyle='rgba(14,18,23,.94)';
        ctx.beginPath();drawCutRect(ctx,bx,by,bw,bh,4);ctx.fill();
        ctx.strokeStyle=nearDone?'#E0B66E':'rgba(184,139,74,.78)';ctx.globalAlpha=nearDone?(0.85+0.15*pulse):0.72;ctx.lineWidth=nearDone?1.8:1.2;ctx.stroke();
        ctx.globalAlpha=1;
        /* 左侧嵌入式徽章：弹药/医疗用补给贴图，维修/故障用实机扳手贴图，其余用对应徽章 */
        const icX=bx+pad+iconSz/2, icY=by+bh/2;
        const supIm=(a._doing==='ammo')?IMG['fx_supply_ammo']:((a._doing==='med')?IMG['fx_supply_med']:null);
        if(supIm&&ready(supIm)){
          ctx.drawImage(supIm,bx+pad,by+pad,iconSz,iconSz);
        }else if(st.icon==='wrench'&&ready(IMG['tool_wrench'])){
          const wim=IMG['tool_wrench'], iw=wim.naturalWidth||wim.width, ih=wim.naturalHeight||wim.height;
          ctx.save();
          ctx.translate(icX,icY);ctx.rotate(-0.55);
          ctx.drawImage(wim,0,ih*0.26,iw,ih*0.48,-iconSz*0.58,-iconSz*0.28,iconSz*1.16,iconSz*0.56);
          ctx.restore();
        }else{
          drawIcon(st.icon,st.c,icX,icY,iconSz*0.92,0,2.0);
        }
        /* 右侧硬边工业进度条轨道 */
        const tx0=bx+pad+iconSz+5, tw=bw-pad*2-iconSz-8, th=Math.max(6,bh*0.36), ty0=by+bh/2-th/2;
        ctx.fillStyle='rgba(43,51,62,.92)';
        ctx.fillRect(tx0,ty0,tw,th);
        const fw=Math.max(3,tw*Math.max(0.04,k));
        ctx.fillStyle=nearDone?'#E0B66E':'#D4A862';
        ctx.fillRect(tx0,ty0,fw,th);
        ctx.strokeStyle='rgba(154,166,180,.35)';ctx.lineWidth=0.8;
        ctx.strokeRect(tx0,ty0,tw,th);
        /* 前缘硬边高亮刻线 */
        ctx.fillStyle='#FFF3D0';
        ctx.fillRect(tx0+fw-2,ty0-0.5,2,th+1);
      }
      /* 维修动作＝真的握一把扳手在拧（2026-10-31 改）：
         以前只在右上角挂一个「扳手小图标」，看不出在拧什么。现在换成
         大号开口扳手，以手柄末端为轴做往复拧动，再沿拧动弧线补一圈虚线，
         配合下面的火花就能读出「在拧螺丝」而不是「站在那儿不动」。 */
      if(st.icon==='wrench'){
        const hx=x+0.44*VIEW.s, hy=y-0.50*VIEW.s;
        const swing=-0.58+Math.sin(T*7.2)*0.52;
        ctx.save();
        ctx.translate(hx,hy);ctx.rotate(swing);
        const wim=IMG['tool_wrench'];
        if(ready(wim)){
          const wl=1.30*VIEW.s, wh=wl;
          ctx.drawImage(wim,-wl*0.055,-wh*0.5,wl,wh);
        }else{
          drawWrenchShape(0.86*VIEW.s,'#FFE8B0','#6E5522');
        }
        ctx.restore();
        /* 拧动弧线：从握持点扫出去，暗示“螺纹在转” */
        ctx.save();
        ctx.strokeStyle='rgba(255,232,176,'+(0.22+0.16*Math.sin(T*9)).toFixed(2)+')';
        ctx.lineWidth=2;ctx.setLineDash([0.09*VIEW.s,0.12*VIEW.s]);
        ctx.beginPath();ctx.arc(hx,hy,0.72*VIEW.s,swing-0.46,swing+0.46);ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }else if(st.icon==='lever'){
        /* 拉闸/合闸专用动画（2026-11-20）：和电路维修同一套「放大工具贴图 + 火花 + 弧线」，
           只是工具换成电闸拉杆。枢轴在贴图底部中央，把那点对准握持点，整根随进度扳动：
           拉闸（BREAKER_LEVER→1）从竖直倒向斜下，合闸反向。到位的最后 15% 带回弹，
           读起来是"用力扳到底"而不是匀速转。贴图未就绪时回退矢量画法，file:// 冷启动不留白。 */
        const hx=x+0.46*VIEW.s, hy=y-0.28*VIEW.s;
        /* 站桩进行中灯状态还是"动作前"的（pullBreaker 在 doing 归零时才切灯），
           所以这次动作是把它扳向**相反**档位：亮着→拉闸(扳下=1)、灭着→合闸(竖直=0)。 */
        const goal=(G.lightState===2)?0:1;
        const from=G.lightState===2?1:0;
        const eased=Math.min(1,Math.max(0,(k-0.82)/0.18));
        const overshoot=Math.sin(eased*Math.PI)*0.10;
        const leverAng=(from+(goal-from)*Math.min(1,k/0.86))*(1.15) + overshoot;
        ctx.save();
        ctx.translate(hx,hy);ctx.rotate(leverAng);
        const lim=IMG['tool_breaker_lever'];
        if(ready(lim)){
          /* 贴图 768²，枢轴约在底部中央 (0.5, 0.86)。按 1.9 格高绘制，
             把枢轴点 (0.5W,0.86H) 落在握持点；整杆向上竖起，旋转即"扳闸"。 */
          const lw=1.9*VIEW.s, lh=lw;
          ctx.drawImage(lim,-0.5*lw,-0.86*lh,lw,lh);
        }else{
          /* 回退：矢量红球拉杆，枢轴同样在底端 */
          ctx.strokeStyle='#C9B79A';ctx.lineWidth=0.13*VIEW.s;ctx.lineCap='round';
          ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-1.32*VIEW.s);ctx.stroke();
          ctx.fillStyle='#D8453A';ctx.beginPath();ctx.arc(0,-1.42*VIEW.s,0.20*VIEW.s,0,7);ctx.fill();
          ctx.fillStyle='#6E6A60';ctx.beginPath();ctx.arc(0,0,0.24*VIEW.s,0,7);ctx.fill();
        }
        ctx.restore();
        /* 扳动弧线：沿拉杆扫过的角度画虚线，暗示"从这里扳到那里" */
        ctx.save();
        ctx.strokeStyle='rgba(212,168,98,'+(0.22+0.16*Math.sin(T*9)).toFixed(2)+')';
        ctx.lineWidth=2;ctx.setLineDash([0.09*VIEW.s,0.12*VIEW.s]);
        ctx.beginPath();ctx.arc(hx,hy,0.95*VIEW.s,-Math.PI/2,-Math.PI/2+1.15);ctx.stroke();
        ctx.setLineDash([]);ctx.restore();
      }
      /* 工具接触点的连续火花，比一次性粒子更能读出「正在修」 */
      if(a._doing==='task'||a._doing==='breaker'||a._doing==='fake'){
        const hx=x+0.72*VIEW.s,hy=y-0.48*VIEW.s;
        ctx.lineCap='round';
        for(let i=0;i<7;i++){
          const ph=(T*2.8+i*0.17)%1, ang=-1.35+i*0.45;
          ctx.strokeStyle='rgba(210,244,255,'+(0.85*(1-ph)).toFixed(2)+')';ctx.lineWidth=2.2;
          const r0=(0.40+0.34*ph)*VIEW.s, r1=r0+0.18*VIEW.s;
          ctx.beginPath();
          ctx.moveTo(hx+Math.cos(ang)*r0,hy+Math.sin(ang)*r0*0.7);
          ctx.lineTo(hx+Math.cos(ang)*r1,hy+Math.sin(ang)*r1*0.7);
          ctx.stroke();
        }
        ctx.fillStyle='rgba(255,255,255,'+(0.55+0.35*Math.sin(T*14)).toFixed(2)+')';
        ctx.beginPath();ctx.arc(hx,hy,2.6,0,7);ctx.fill();
      }
      ctx.restore();
    }
    function drawWeapon(a,T,layer){
      if(!a.alive||a.downed)return;
      const stabAct=!!(a.act&&a.act.kind==='stab');
      const shootAct=!!(a.act&&a.act.kind==='shoot');
      const isRifleMode=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G));
      const isGunHold=isRifleMode&&!(G.brawlMode&&!G.bioMode&&a.alien)&&!(G.bioMode&&a.alien);
      const showGun=shootAct||isGunHold;
      if(!stabAct&&!showGun)return;

      const off=actOffset(a);
      const _axw=ixOf(a), _ayw=iyOf(a);
      const x=SX(_axw)+(off?off.x:0), y=SY(_ayw)+(off?off.y:0);

      /* 刀击仅画在前景层 */
      if(a.alien&&stabAct){
        if(layer==='back')return;
        const p=Math.min(1,a.act.t/a.act.dur);
        const thrust=Math.sin(Math.min(1,p*1.35)*Math.PI);
        const ang=a.act.ang+Math.sin(p*Math.PI)*0.22;
        const hx=x+Math.cos(ang)*(0.18+0.17*thrust)*VIEW.s;
        const hy=y+Math.sin(ang)*(0.18+0.17*thrust)*VIEW.s-0.52*VIEW.s;
        const len=(0.26+0.16*thrust)*VIEW.s;
        const tipX=hx+Math.cos(ang)*len, tipY=hy+Math.sin(ang)*len;
        ctx.save();ctx.lineCap='round';
        ctx.strokeStyle='#2E3742';ctx.lineWidth=3;
        ctx.beginPath();
        ctx.moveTo(hx-Math.cos(ang)*0.06*VIEW.s,hy-Math.sin(ang)*0.06*VIEW.s);
        ctx.lineTo(hx,hy);ctx.stroke();
        ctx.strokeStyle='#E9EDF4';ctx.lineWidth=2.4;
        ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(tipX,tipY);ctx.stroke();
        ctx.strokeStyle='#8A94A3';ctx.lineWidth=0.9;
        ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(tipX,tipY);ctx.stroke();
        if(thrust>0.55){
          ctx.fillStyle='rgba(255,255,255,'+(0.35+0.45*thrust).toFixed(2)+')';
          ctx.beginPath();ctx.arc(tipX,tipY,1.8,0,7);ctx.fill();
        }
        ctx.restore();
        return;
      }

      if(!showGun)return;
      const usePistol=(!isRifleMode)||((a._weaponSlot||1)===2);
      /* 主武器步枪常态与射击均已由 CREW_RIFLE_4DIR 真实手臂持枪帧接管，跳过多余叠枪 */
      if(!usePistol){
        const r4Im=CREW_RIFLE_4DIR[(a.i%15)+1];
        if(r4Im&&r4Im.complete&&r4Im.naturalWidth>0)return;
      }
      /* 计算瞄准角与前后遮挡层级（2.5D 防穿模透视）：
         - 朝上（sa < -0.35，背对镜头）：画在角色背后层（layer==='back'），锚点外移到肩侧外缘，
           枪托藏在肩后，枪身中前段从肩侧向上自然探出，绝不横穿人物躯干或头部；
         - 朝前/左右/下（sa >= -0.35）：画在角色前景层（layer==='front'），紧贴胸前持枪位。 */
      let ang=shootAct?(a.act.ang!=null?a.act.ang:dirAng(a)):(a.aim!=null?a.aim:dirAng(a));
      const ca=Math.cos(ang), sa=Math.sin(ang);
      const isBehind=(sa<-0.35);
      if(layer==='back'&&!isBehind)return;
      if(layer!=='back'&&isBehind)return;

      const gunIm=usePistol?WEAPON_PISTOL_IMG:WEAPON_RIFLE_IMG;
      const gunReady=!!(gunIm&&gunIm.complete&&gunIm.naturalWidth>0);

      /* 脚步微晃 + 击发后坐位移 + 枪口上跳 */
      const walkBob=a.moving?Math.sin(T*14)*0.025*VIEW.s:0;
      let recoilPx=0, climbRad=0, flashAlpha=0;
      if(shootAct&&a.act.dur>0){
        const p=Math.max(0,Math.min(1,(a.act.t||0)/a.act.dur));
        const kick=Math.sin(Math.min(1,p*2.4)*Math.PI)*(1-p*0.55);
        recoilPx=kick*(usePistol?0.12:0.16)*VIEW.s;
        climbRad=-kick*(usePistol?0.16:0.11)*(ca<0?-1:1);
        if(p<0.38)flashAlpha=1-p/0.38;
      }

      const s=VIEW.s;
      let ax, ay;
      if(isBehind){
        /* 背向视角：锚点固定在瞄准侧肩部外缘，枪身沿斜上方探出，避免穿透躯干 */
        const side=(ca>=0?1:-1);
        ax=x+side*0.23*s+ca*0.12*s;
        ay=y-0.42*s+sa*0.10*s+walkBob;
      }else{
        /* 正向/侧向视角：胸前偏瞄准侧自然端枪 */
        ax=x+ca*0.17*s;
        ay=y-0.34*s+sa*0.09*s+walkBob;
      }

      const drawAng=ang+climbRad;
      const flipY=(ca<0);

      ctx.save();
      ctx.translate(ax-Math.cos(drawAng)*recoilPx, ay-Math.sin(drawAng)*recoilPx);
      ctx.rotate(drawAng);
      if(flipY)ctx.scale(1,-1);

      const gLen=(usePistol?0.42:0.78)*s;
      const gH=usePistol?(gLen*0.72):(gLen*(gunReady?(gunIm.naturalHeight/Math.max(1,gunIm.naturalWidth)):0.36));
      /* 朝上在背后时只露出前中段，枪托被肩膀自然遮挡 */
      const xOffset=isBehind?(-gLen*0.14):(-gLen*0.28);

      if(gunReady){
        ctx.save();
        if(!usePistol){
          /* rifle-icon.webp 原图枪口朝左，局部水平翻转使枪口统一朝 +X */
          ctx.translate(xOffset+gLen*0.5, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(gunIm, -gLen*0.5, -gH*0.5, gLen, gH);
        }else{
          ctx.drawImage(gunIm, xOffset, -gH*0.5, gLen, gH);
        }
        ctx.restore();
      }else{
        ctx.fillStyle='#2B3646';
        ctx.fillRect(xOffset, -gH*0.22, gLen, gH*0.44);
      }

      /* 枪口定向多瓣火舌枪口焰（仅保留真实枪口焰，彻底移除假圆点手套） */
      if(flashAlpha>0.02){
        const tipX=xOffset+gLen+1;
        const tipY=-gH*0.08;
        const fLen=(usePistol?0.24:0.38)*s*(0.75+0.35*flashAlpha);
        const fW=(usePistol?0.11:0.15)*s;
        ctx.save();
        ctx.globalAlpha=flashAlpha*0.95;
        ctx.fillStyle='#FFF7CC';
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX+fLen*0.55, tipY-fW);
        ctx.lineTo(tipX+fLen, tipY);
        ctx.lineTo(tipX+fLen*0.55, tipY+fW);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle='rgba(255, 168, 48, 0.78)';
        ctx.beginPath();
        ctx.arc(tipX+fLen*0.25, tipY, fW*0.9, 0, Math.PI*2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    /* ---- 加色混合特效层（2026-11-01）----
       贴图由 tools/gen-facility-sprites.py --fx 用本地 SDXL 出图，**纯黑底**。
       画的时候 globalCompositeOperation='lighter'：黑色不贡献任何亮度，天然等于透明，
       光晕的衰减能完整保留 —— 白底抠图会把外圈削成一圈硬边，这是特效不能走抠图的原因。
       贴图没就绪（file:// 冷启动）时返回 false，调用方回退到原来的矢量画法。 */
    function drawFxSprite(key,x,y,w,h,alpha,rot,frame,grid){
      const im=IMG[key];
      if(!ready(im))return false;
      const n=grid||1, tot=n*n;
      const f=n>1?(((frame|0)%tot)+tot)%tot:0;
      const sw=im.naturalWidth/n, sh=im.naturalHeight/n;
      const sx=(f%n)*sw, sy=((f/n)|0)*sh;
      ctx.save();
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=Math.max(0,Math.min(1,alpha));
      ctx.translate(x,y);
      if(rot)ctx.rotate(rot);
      ctx.drawImage(im,sx,sy,sw,sh,-w/2,-h/2,w,h);
      ctx.restore();
      return true;
    }
    /* ---- 特效层：在角色之后、战争迷雾之前绘制 ---- */
    function drawFx(d,T){
      for(const f of G.fx){
        f.t-=d;
        if(f.t<=0)continue;
        if(f.x!=null&&!visibleAt(f.x,f.y))continue;
        if(f.type==='tracer'&&!(visibleAt(f.x1,f.y1)||visibleAt(f.x2,f.y2)))continue;
        const D=f.dur||0.6,p=1-Math.max(0,f.t)/D,a=1-p;
        paintFxHit(f,p,a,T);paintFxTask(f,p,a,T);paintFxSite(f,p,a,T);paintFxGun(f,p,a,T);
      }
      G.fx=G.fx.filter(f=>f.t>0);
    }
    /* 伤害与武器特效：刀光 / 血花 / 弹道 / 枪口 / 命中环（drawFx 拆分第一批，纯表现层，不碰判定） */
    function paintFxHit(f,p,a,T){
        if(f.type==='slash'){
          const a0=f.ang-1.6+2.6*p;
          const rO=(0.62+0.95*p)*VIEW.s, rI=(0.38+0.75*p)*VIEW.s;
          ctx.save();ctx.translate(SX(f.x),SY(f.y));ctx.lineCap='round';
          ctx.beginPath();
          ctx.arc(0,0,rO,a0-0.55,a0+0.55);
          ctx.arc(0,0,rI,a0+0.55,a0-0.55,true);
          ctx.closePath();
          ctx.fillStyle='rgba(200,225,255,'+(0.30*a).toFixed(2)+')';ctx.fill();
          ctx.strokeStyle='rgba(255,245,235,'+(0.95*a).toFixed(2)+')';ctx.lineWidth=1.5+6*a;
          ctx.beginPath();ctx.arc(0,0,rO,a0-0.5,a0+0.5);ctx.stroke();
          ctx.strokeStyle='rgba(224,87,79,'+(0.85*a).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(0,0,rI,a0-0.62,a0+0.62);ctx.stroke();
          ctx.fillStyle='rgba(255,255,255,'+a.toFixed(2)+')';
          ctx.beginPath();ctx.arc(Math.cos(a0)*rO,Math.sin(a0)*rO,3.2,0,7);ctx.fill();
          ctx.restore();
        }else if(f.type==='blood'){
          for(let i=0;i<12;i++){
            const sp=0.4+(((i*37)%10)/10)*1.2;
            const ang=f.ang+(((i*53)%100)/100-0.5)*1.4;
            const dist=sp*(0.25+k1(p))*VIEW.s;
            const px=SX(f.x)+Math.cos(ang)*dist, py=SY(f.y)+Math.sin(ang)*dist+p*p*0.28*VIEW.s;
            ctx.fillStyle='rgba(150,20,20,'+(0.85*a).toFixed(2)+')';
            ctx.beginPath();ctx.ellipse(px,py,3.1*(1-p*0.45),1.9*(1-p*0.45),ang,0,7);ctx.fill();
          }
        }else if(f.type==='tracer'){
          const x1=SX(f.x1),y1=SY(f.y1),x2=SX(f.x2),y2=SY(f.y2);
          ctx.save();ctx.lineCap='round';
          ctx.strokeStyle='rgba(255,225,140,'+(0.26*a).toFixed(2)+')';ctx.lineWidth=11;
          ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
          const g=ctx.createLinearGradient(x1,y1,x2,y2);
          g.addColorStop(0,'rgba(255,250,220,'+a.toFixed(2)+')');
          g.addColorStop(0.75,'rgba(255,220,120,'+(0.85*a).toFixed(2)+')');
          g.addColorStop(1,'rgba(255,255,255,0)');
          ctx.strokeStyle=g;ctx.lineWidth=2+3.6*a;
          ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
          ctx.restore();
        }else if(f.type==='muzzle'){
          const x=SX(f.x),y=SY(f.y),g=ctx.createRadialGradient(x,y,0,x,y,0.9*VIEW.s);
          g.addColorStop(0,'rgba(255,250,210,'+a.toFixed(2)+')');
          g.addColorStop(0.35,'rgba(255,200,90,'+(0.55*a).toFixed(2)+')');
          g.addColorStop(1,'rgba(255,180,60,0)');
          ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,0.9*VIEW.s,0,7);ctx.fill();
          ctx.strokeStyle='rgba(255,240,180,'+a.toFixed(2)+')';ctx.lineWidth=2;
          for(let i=0;i<4;i++){
            const ang=(f.ang||0)+i*Math.PI/2+0.3, r0=0.12*VIEW.s, r1=(0.5+0.4*a)*VIEW.s;
            ctx.beginPath();ctx.moveTo(x+Math.cos(ang)*r0,y+Math.sin(ang)*r0);
            ctx.lineTo(x+Math.cos(ang)*r1,y+Math.sin(ang)*r1);ctx.stroke();
          }
        }else if(f.type==='impact'){
          const x=SX(f.x),y=SY(f.y);
          ctx.strokeStyle='rgba(255,210,160,'+(0.9*a).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x,y,(0.12+0.7*p)*VIEW.s,0,7);ctx.stroke();
          ctx.strokeStyle='rgba(255,235,190,'+(0.7*a).toFixed(2)+')';ctx.lineWidth=1.5;
          for(let i=0;i<6;i++){
            const ang=i*1.047+0.4, r0=(0.18+0.5*p)*VIEW.s, r1=(0.3+0.65*p)*VIEW.s;
            ctx.beginPath();ctx.moveTo(x+Math.cos(ang)*r0,y+Math.sin(ang)*r0);
            ctx.lineTo(x+Math.cos(ang)*r1,y+Math.sin(ang)*r1);ctx.stroke();
          }
          ctx.fillStyle='rgba(190,30,30,'+a.toFixed(2)+')';
          ctx.beginPath();ctx.arc(x,y,2.4,0,7);ctx.fill();
        }else if(f.type==='wallImpact'){
          const mat=f.mat||'steel';
          const im=IMG['fx_impact_'+mat]||IMG['fx_impact_steel'];
          const x=SX(f.x), y=SY(f.y);
          const rot=(f.ang||0)+Math.PI;
          const sz=1.35*VIEW.s;
          if(ready(im)){
            const n=4, tot=16;
            const fr=Math.min(tot-1,Math.max(0,Math.floor(p*tot)));
            const sw=im.naturalWidth/n, sh=im.naturalHeight/n;
            const sx=(fr%n)*sw, sy=Math.floor(fr/n)*sh;
            ctx.save();
            ctx.globalCompositeOperation=(mat==='steel')?'lighter':'source-over';
            ctx.globalAlpha=Math.max(0,Math.min(1,a*1.15));
            ctx.translate(x,y);
            ctx.rotate(rot);
            ctx.drawImage(im,sx,sy,sw,sh,-sz/2,-sz/2,sz,sz);
            ctx.restore();
          }else{
            const col=mat==='glass'?'rgba(218,236,246,'
              :(mat==='wood'?'rgba(196,148,96,'
                :(mat==='armor'?'rgba(240,180,92,'
                  :'rgba(255,212,130,'));
            ctx.save();
            ctx.translate(x,y);ctx.rotate(rot);
            ctx.strokeStyle=col+a.toFixed(2)+')';
            ctx.lineWidth=1.8;ctx.lineCap='butt';
            for(let k=0;k<4;k++){
              const ka=(k-1.5)*0.42;
              const r0=(0.08+0.18*p)*VIEW.s, r1=(0.24+0.34*p)*VIEW.s;
              ctx.beginPath();ctx.moveTo(Math.cos(ka)*r0,Math.sin(ka)*r0);
              ctx.lineTo(Math.cos(ka)*r1,Math.sin(ka)*r1);ctx.stroke();
            }
            ctx.restore();
          }
        }
    }

    /* 任务与补给特效：完成环 / 申请单 / 拾取 / 复电（drawFx 拆分第一批） */
    function paintFxTask(f,p,a,T){
        if(f.type==='done'){
          const x=SX(f.x),y=SY(f.y);
          /* 维修/任务完成：**只留细小电流**（2026-11-01 用户：原来那圈全息光环光污染）。
             换成同一条电弧贴图的小尺寸版本，透明度压到 0.42、尺寸只有 0.35 格，
             并且随进度快速衰减 —— 读起来是"设备收尾时啪一下的小电弧"，
             不是"原地放了个大招"。 */
          const sz=(0.34+0.26*p)*VIEW.s;
          drawFxSprite('fx_arc',x,y,sz,sz,a*0.42*0.55,0,Math.floor(f.t*30),2);
          /* ✓ 是"完成"的语义标记，不是特效本体，保留但收小、收暗 */
          ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillStyle='rgba(214,236,226,'+(a*0.85).toFixed(2)+')';
          ctx.fillText('✓',x-0.72*VIEW.s,y-(1.32+0.28*p)*VIEW.s);
        }else if(f.type==='qual'){
          const qr=0.40*VIEW.s;
          const x=SX(f.x)+1.45*VIEW.s,y=SY(f.y)-(2.05+0.6*p)*VIEW.s;
          ctx.strokeStyle='rgba(240,198,116,'+a.toFixed(2)+')';ctx.lineWidth=2.2;
          ctx.beginPath();ctx.arc(x,y,qr,0,7);ctx.stroke();
          ctx.fillStyle='rgba(240,198,116,'+(0.20*a).toFixed(2)+')';
          ctx.beginPath();ctx.arc(x,y,qr,0,7);ctx.fill();
          ctx.font='600 13px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillStyle='rgba(255,244,214,'+a.toFixed(2)+')';
          ctx.strokeStyle='rgba(8,10,14,'+(0.6*a).toFixed(2)+')';ctx.lineWidth=3;
          ctx.strokeText('申请单 +1',x,y+1);
          ctx.fillText('申请单 +1',x,y+1);
          ctx.strokeStyle='rgba(240,198,116,'+(0.55*a).toFixed(2)+')';ctx.lineWidth=1.8;
          ctx.beginPath();ctx.ellipse(SX(f.x),SY(f.y),(0.5+1.0*p)*VIEW.s,(0.3+0.55*p)*VIEW.s,0,0,7);ctx.stroke();
        }else if(f.type==='pickup'){
          const isMed=f.item==='med';
          const c=isMed?'#8FA86B':'#D4A862';
          const rgba=isMed?'143,168,107':'212,168,98';
          const x=SX(f.x),y=SY(f.y);
          ctx.strokeStyle='rgba('+rgba+','+(0.55*a).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.ellipse(x,y,(0.45+0.6*p)*VIEW.s,(0.28+0.35*p)*VIEW.s,0,0,7);ctx.stroke();
          const pg=ctx.createLinearGradient(x,y-1.8*VIEW.s,x,y);
          pg.addColorStop(0,'rgba('+rgba+',0)');
          pg.addColorStop(0.6,'rgba('+rgba+','+(0.30*a).toFixed(2)+')');
          pg.addColorStop(1,'rgba('+rgba+','+(0.08*a).toFixed(2)+')');
          ctx.fillStyle=pg;
          ctx.beginPath();
          ctx.moveTo(x-0.18*VIEW.s,y);ctx.lineTo(x-0.32*VIEW.s,y-1.8*VIEW.s);
          ctx.lineTo(x+0.32*VIEW.s,y-1.8*VIEW.s);ctx.lineTo(x+0.18*VIEW.s,y);ctx.closePath();ctx.fill();
          ctx.fillStyle='rgba('+rgba+','+(0.22*a).toFixed(2)+')';
          ctx.beginPath();ctx.arc(x,y-1.0*VIEW.s,0.62*VIEW.s,0,7);ctx.fill();
          drawIcon(isMed?'cross':'bullet',c,x,y-(0.8+0.5*p)*VIEW.s,0.76*VIEW.s,0);
          ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.lineWidth=3;ctx.strokeStyle='rgba(8,12,10,.75)';
          const label=isMed?'拿到医疗包':'拿到子弹';
          ctx.strokeText(label,x,y-(1.9+0.25*p)*VIEW.s);
          ctx.fillStyle='rgba(235,245,240,'+a.toFixed(2)+')';
          ctx.fillText(label,x,y-(1.9+0.25*p)*VIEW.s);
        }else if(f.type==='power'){
          const x=SX(f.x),y=SY(f.y);
          /* 主视觉：Blender 渲染的电弧图集（4 帧）。没就绪才回退矢量。 */
          const sz=(1.1+1.5*p)*VIEW.s;
          const fr=Math.floor(f.t*26);
          if(!drawFxSprite('fx_arc',x,y,sz,sz,a*0.95,f.t*1.7,fr,2)){
            ctx.strokeStyle='rgba(212,168,98,'+a.toFixed(2)+')';ctx.lineWidth=2.4;
            ctx.beginPath();ctx.arc(x,y,(0.5+1.4*p)*VIEW.s,0,7);ctx.stroke();
          }
          /* 冲击环保留：电弧负责"电"，环负责"波及范围"，两者不重复 */
          ctx.strokeStyle='rgba(212,168,98,'+(a*0.5).toFixed(2)+')';ctx.lineWidth=1.6;
          ctx.beginPath();ctx.arc(x,y,(0.5+1.4*p)*VIEW.s,0,7);ctx.stroke();
        }
    }

    /* 设施与状态特效：治疗 / 搜查 / 施工火星 / 火花 / 护盾 / 治疗光束 / 拘留 / 警报 / 钻管道（drawFx 拆分第一批） */
    function paintFxSite(f,p,a,T){
        if(f.type==='heal'){
          const x=SX(f.x),y=SY(f.y);
          ctx.strokeStyle='rgba(143,168,107,'+a.toFixed(2)+')';ctx.lineWidth=2.4;
          ctx.beginPath();ctx.arc(x,y,(0.35+1.0*p)*VIEW.s,0,7);ctx.stroke();
          drawIcon('revive','#C8D8A8',x,y-(0.3+0.8*p)*VIEW.s,0.5*VIEW.s,0);
        }else if(f.type==='search'){
          const x=SX(f.x),y=SY(f.y);
          ctx.strokeStyle='rgba(212,168,98,'+(0.8*a).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x,y,(0.3+0.9*p)*VIEW.s,0,7);ctx.stroke();
          drawIcon('lens','#E0B66E',x,y-(0.4+0.5*p)*VIEW.s,0.45*VIEW.s,0);
        }else if(f.type==='workSpark'){
          const x=SX(f.x),y=SY(f.y)-0.2*VIEW.s;
          /* 主视觉：SDXL 焊花（加色混合）；没就绪回退到矢量短线 */
          const sz=(0.58+0.26*p)*VIEW.s;
          /* 4 帧循环：按剩余时间推进，同一个火花播完正好走完一轮 */
          const fr=Math.floor((1-p)*4*2.2);
          if(!drawFxSprite('fx_weld',x,y,sz,sz,a*0.52,f.ang||0,fr,2)){
            ctx.strokeStyle='rgba(180,230,255,'+(0.9*a).toFixed(2)+')';ctx.lineWidth=1.5;ctx.lineCap='round';
            for(let i=0;i<3;i++){
              const ang=f.ang+i*2.1, r0=(0.1+0.5*p)*VIEW.s;
              ctx.beginPath();
              ctx.moveTo(x+Math.cos(ang)*r0,y+Math.sin(ang)*r0*0.6);
              ctx.lineTo(x+Math.cos(ang)*(r0+0.14*VIEW.s),y+Math.sin(ang)*(r0+0.14*VIEW.s)*0.6-0.06*VIEW.s);
              ctx.stroke();
            }
          }
        }else if(f.type==='spark'){
          const ang0=Math.abs(Math.sin(f.t*18));
          const sz=(0.9+0.5*ang0)*VIEW.s;
          if(!drawFxSprite('fx_arc',SX(f.x),SY(f.y),sz,sz,(0.55+0.45*ang0)*a,
              f.t*9,Math.floor(f.t*22),2)){
            ctx.strokeStyle='rgba(150,220,255,'+(ang0*0.95).toFixed(2)+')';ctx.lineWidth=2;
            for(let i=0;i<5;i++){
              const ang=f.t*7+i*1.7, r0=0.25*VIEW.s, r1=(0.7+ang0*0.5)*VIEW.s;
              ctx.beginPath();
              ctx.moveTo(SX(f.x)+Math.cos(ang)*r0,SY(f.y)+Math.sin(ang)*r0);
              ctx.lineTo(SX(f.x)+Math.cos(ang)*r1,SY(f.y)+Math.sin(ang)*r1);
              ctx.stroke();
            }
          }
        }else if(f.type==='shield'){
          ctx.strokeStyle='rgba(212,168,98,'+(0.92*a).toFixed(2)+')';ctx.lineWidth=3;
          ctx.beginPath();ctx.arc(SX(f.x),SY(f.y),(0.4+1.6*p)*VIEW.s,0,7);ctx.stroke();
          ctx.strokeStyle='rgba(154,166,180,'+(0.58*a).toFixed(2)+')';
          ctx.beginPath();ctx.arc(SX(f.x),SY(f.y),1.1*VIEW.s,0,7);ctx.stroke();
        }else if(f.type==='healBeam'){
          const x1=SX(f.x1),y1=SY(f.y1),x2=SX(f.x2),y2=SY(f.y2);
          ctx.save();ctx.setLineDash([5,4]);ctx.lineDashOffset=-T*30;
          ctx.strokeStyle='rgba(127,227,180,'+(0.65*a).toFixed(2)+')';ctx.lineWidth=2.2;
          ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle='rgba(127,227,180,'+(0.45*a).toFixed(2)+')';ctx.lineWidth=1.4;
          ctx.beginPath();ctx.arc(x2,y2,(0.35+0.8*p)*VIEW.s,0,7);ctx.stroke();
          ctx.restore();
        }else if(f.type==='detain'){
          const x1=SX(f.x1),y1=SY(f.y1),x2=SX(f.x2),y2=SY(f.y2);
          ctx.strokeStyle='rgba(255,138,101,'+(0.75*a).toFixed(2)+')';ctx.lineWidth=2.4;
          ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
          ctx.strokeStyle='rgba(255,107,97,'+(0.85*a).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x2,y2,(0.4+0.9*p)*VIEW.s,0,7);ctx.stroke();
          ctx.setLineDash([3,3]);
          ctx.strokeStyle='rgba(255,180,160,'+(0.5*a).toFixed(2)+')';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.arc(x2,y2,0.52*VIEW.s,0,7);ctx.stroke();
          ctx.setLineDash([]);
        }else if(f.type==='alarm'){
          const x=SX(f.x),y=SY(f.y);
          for(let i=0;i<3;i++){
            const k=Math.max(0,Math.min(1,p-i*0.18));
            if(k<=0)continue;
            ctx.strokeStyle='rgba(255,107,97,'+(0.55*(1-k)*a).toFixed(2)+')';ctx.lineWidth=2;
            ctx.beginPath();ctx.arc(x,y,(0.4+1.5*k)*VIEW.s,0,7);ctx.stroke();
          }
        }else if(f.type==='pipefx'){
          const x=SX(f.x),y=SY(f.y);
          for(let i=0;i<3;i++){
            const k=Math.max(0,Math.min(1,p-i*0.15));
            if(k<=0)continue;
            ctx.strokeStyle='rgba(168,150,255,'+(0.7*(1-k)*a).toFixed(2)+')';ctx.lineWidth=2;
            ctx.beginPath();ctx.ellipse(x,y,(0.3+1.1*k)*VIEW.s,(0.2+0.7*k)*VIEW.s,0,0,7);ctx.stroke();
          }
        }
    }

    /* 近身与开枪的收尾描边（drawFx 拆分第一批） */
    function paintFxGun(f,p,a,T){
        if(f.type==='knife'){
          ctx.strokeStyle='rgba(224,87,79,'+a.toFixed(2)+')';ctx.lineWidth=3;
          ctx.beginPath();ctx.arc(SX(f.x),SY(f.y),(0.3+1.3*p)*VIEW.s,0,7);ctx.stroke();
        }else if(f.type==='shot'){
          ctx.strokeStyle='rgba(255,235,150,'+a.toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.moveTo(SX(f.x1),SY(f.y1));ctx.lineTo(SX(f.x2),SY(f.y2));ctx.stroke();
        }else if(f.type==='shell'){
          const elapsed=Math.max(0,(f.dur||0.55)-Math.max(0,f.t||0));
          const gx=f.x+(f.vx||0)*elapsed;
          const gy=f.y+(f.vy||0)*elapsed;
          const zRaw=(f.z||0.35)+(f.vz||2.0)*elapsed-4.9*elapsed*elapsed;
          const z=(zRaw>=0)?zRaw:Math.abs(zRaw)*0.32;
          const sx=SX(gx), sy=SY(gy)-z*VIEW.s;
          ctx.save();
          ctx.globalAlpha=Math.min(1,a*1.4);
          ctx.translate(sx,sy);
          ctx.rotate((f.rot||0)+(f.vrot||12)*elapsed);
          ctx.fillStyle='#EAB308';
          ctx.fillRect(-2.4,-1.0,4.8,2.0);
          ctx.fillStyle='#FEF08A';
          ctx.fillRect(-1.8,-0.8,2.0,0.8);
          ctx.restore();
        }else if(f.type==='flyby'){
          /* 借鉴 Duckov 擦弹风痕：敌弹从玩家身侧高速掠过时的短促空气切痕 */
          const fx=SX(f.x), fy=SY(f.y);
          const len=(0.9+0.6*p)*VIEW.s;
          ctx.save();
          ctx.globalAlpha=Math.max(0,a*0.65);
          ctx.translate(fx,fy);
          ctx.rotate(f.ang||0);
          const fg=ctx.createLinearGradient(-len*0.6,0,len*0.6,0);
          fg.addColorStop(0,'rgba(226,232,240,0)');
          fg.addColorStop(0.5,'rgba(248,250,252,0.85)');
          fg.addColorStop(1,'rgba(226,232,240,0)');
          ctx.strokeStyle=fg;
          ctx.lineWidth=1.5;
          ctx.beginPath();ctx.moveTo(-len*0.6,0);ctx.lineTo(len*0.6,0);ctx.stroke();
          ctx.restore();
        }
    }

    /* 头顶常显「席位号 + 名字」；编号永远在前，会议里也用同一套标签 */
    let TAG_RECTS=[];
    /* 文字量测缓存：DEV 全知标签每帧要量 15~30 条文本，measureText 在部分机器上很贵。
       键带字体，避免切换字号后读到旧宽度。 */
    const MEASURE=new Map();
    function textW(txt){
      const k=ctx.font+'|'+txt;
      let v=MEASURE.get(k);
      if(v!==undefined)return v;
      v=ctx.measureText(txt).width;
      if(MEASURE.size>800)MEASURE.clear();
      MEASURE.set(k,v);
      return v;
    }
    /* 身份/凶手标签预渲染成小精灵：DEV 每帧只 drawImage，不再重复 roundRect + fillText。
       文本变化很少（名字/身份/状态），缓存命中率接近 100%。 */
    const LABELSPR={};
    function labelSprite(txt,fg,bg){
      const d=Math.min(3,Math.max(1,dpr||1));
      const key=d+'|'+bg+'|'+fg+'|'+txt;
      if(LABELSPR[key])return LABELSPR[key];
      ctx.save();ctx.font='500 11px system-ui';
      const tw=ctx.measureText(txt).width;ctx.restore();
      const w=Math.ceil(tw+8),h=16;
      const c=document.createElement('canvas');
      c.width=Math.ceil(w*d);c.height=Math.ceil(h*d);
      const o=c.getContext('2d');
      o.setTransform(d,0,0,d,0,0);
      o.font='500 11px system-ui';o.textAlign='center';o.textBaseline='middle';
      o.fillStyle=bg;o.beginPath();drawCutRect(o,0,0,w,h,3);o.fill();
      o.fillStyle=fg;o.fillText(txt,w/2,h/2+0.5);
      return(LABELSPR[key]={c,w,h});
    }
    /* 幽灵光晕预渲染：以前每个幽灵每帧 createRadialGradient + fill。 */
    let GHOST_GLOW=null;
    function ghostGlow(){
      if(GHOST_GLOW)return GHOST_GLOW;
      const R=96,c=document.createElement('canvas');c.width=c.height=R*2;
      const o=c.getContext('2d');
      const g=o.createRadialGradient(R,R,0,R,R,R);
      g.addColorStop(0,'rgba(154,166,180,.20)');
      g.addColorStop(1,'rgba(154,166,180,0)');
      o.fillStyle=g;o.fillRect(0,0,R*2,R*2);
      return(GHOST_GLOW=c);
    }
    /* 统一敌我识别（IFF）：覆盖 brawl / bio / 5 个写实战术模式；经典/盲鬼推理局严守不泄密原则 */
    function iffOf(a){
      if(!a||!G)return null;
      const isMe=!G.spectMode&&G.me&&a.i===G.me.i;
      if(!G.brawlMode&&!G.extMode){
        if(isMe)return {kind:'me',tag:'',col:'#F0C674',bg:'rgba(40,31,12,.92)',bd:'rgba(240,198,116,.82)',ring:'rgba(240,198,116,.55)'};
        if(isMyMate(a))return {kind:'mate',tag:'◆同族',col:'#FF6B63',bg:'rgba(46,12,12,.94)',bd:'rgba(224,87,79,.92)',ring:'rgba(224,87,79,.45)'};
        return null;
      }
      if(isMe){
        return {kind:'me',tag:'◆我',col:'#F0C674',bg:'rgba(42,32,12,.95)',bd:'rgba(240,198,116,.95)',ring:'rgba(240,198,116,.85)'};
      }
      if(G.extMode==='escort'&&a._isVip){
        const isFoe=!G.spectMode&&G.me&&!!G.me.alien;
        return {kind:'vip',tag:isFoe?'★目标VIP':'★护送VIP',col:'#F0C674',bg:isFoe?'rgba(56,18,12,.95)':'rgba(46,36,10,.95)',bd:'#F0C674',ring:'rgba(240,198,116,.95)'};
      }
      if(G.bioMode&&a._brawlUlt){
        const isFoe=!G.spectMode&&G.me&&!!G.me.alien;
        return {kind:isFoe?'foe':'ally',tag:isFoe?'★敌方英雄':'★人类英雄',col:'#FBBF24',bg:isFoe?'rgba(56,14,14,.95)':'rgba(42,32,10,.95)',bd:'#FBBF24',ring:'rgba(251,191,36,.9)'};
      }
      if(G.ffaMode){
        const bag=(G.extMode==='extract'&&(a._bagVal|0)>0)?(' $'+(a._bagVal|0)):'';
        return {kind:'foe',tag:'◆敌方'+bag,col:'#FF6B63',bg:'rgba(54,12,14,.95)',bd:'rgba(255,82,82,.95)',ring:'rgba(255,77,79,.78)'};
      }
      const isFoe=G.spectMode?!!a.alien:(!!a.alien!==!!(G.me&&G.me.alien));
      let tag=isFoe?'◆敌方':'◆友方';
      if(G.bioMode)tag=a.alien?(isFoe?'◆敌方僵尸':'◆友方僵尸'):(isFoe?'◆敌方人类':'◆友方人类');
      else if(G.extMode==='escape')tag=a.alien?(isFoe?'◆猎手':'◆友方猎手'):(isFoe?'◆逃生者':'◆友方逃生');
      else if(G.extMode==='control'||G.extMode==='demolition')tag=isFoe?'◆敌方':'◆友方';
      else if(G.extMode==='escort')tag=a.alien?(isFoe?'◆伏击':'◆友方伏击'):(isFoe?'◆护卫':'◆友方护卫');
      return isFoe
        ? {kind:'foe',tag,col:'#FF6B63',bg:'rgba(54,12,14,.95)',bd:'rgba(255,82,82,.95)',ring:'rgba(255,77,79,.80)'}
        : {kind:'ally',tag,col:'#52B8FF',bg:'rgba(10,28,50,.94)',bd:'rgba(77,168,255,.95)',ring:'rgba(56,189,248,.78)'};
    }

    function drawNameTag(a,x,y,isMe){
      /* 濒死致盲（2026-12-15）：被击倒期间仍可看见视野内人员与状态，但看不到他人头顶身份/编号 */
      if(!isMe&&!G.spectMode&&!G.dev&&G.me&&G.me.alive&&(G.me.downed||(G.me.stunT||0)>0))return;
      x=Math.round(x); y=Math.round(y);
      const no=seatNo(a), nm=a.name;
      ctx.save();
      ctx.font='600 10.5px system-ui';
      const wNo=textW(no), wNm=textW(nm);
      const iff=iffOf(a);
      const roleTag=(iff&&iff.tag)?iff.tag:'';
      const resTag=(!isMe&&a.alive&&!G.spectMode&&lastAlienEvo(G.me))
        ?(' 弹'+(a.bullet|0)+' 药'+(a.medkit|0)+' 单'+(a.qual|0)):'';
      const wRes=resTag?textW(resTag):0;
      const wRole=roleTag?(textW(roleTag)+6):0;
      const w=Math.ceil(wNo+wNm+17+wRole+wRes), h=16;
      /* 同屏标签互相压住时向上错开，保证编号和名字始终可读 */
      for(let k=0;k<12;k++){
        let hit=false;
        for(const r of TAG_RECTS){
          if(Math.abs(r.x-x)<(r.w+w)/2+3 && Math.abs(r.y-y)<(r.h+h)/2+1){hit=true;break;}
        }
        if(!hit)break;
        y-=h+2;
      }
      y=Math.round(y);
      TAG_RECTS.push({x,y,w,h});
      const rx=Math.round(x-w/2), ry=Math.round(y-h/2);
      ctx.fillStyle=iff?iff.bg:(isMe?'rgba(40,31,12,.92)':'rgba(14,18,23,.88)');
      ctx.beginPath();drawCutRect(ctx,rx,ry,w,h,3);ctx.fill();
      ctx.strokeStyle=iff?iff.bd:(isMe?'rgba(212,168,98,.82)':'rgba(154,166,180,.42)');
      ctx.lineWidth=(iff&&(iff.kind==='foe'||iff.kind==='ally'||iff.kind==='vip'||iff.kind==='mate'))?1.5:1;ctx.stroke();
      ctx.textAlign='left';ctx.textBaseline='middle';
      ctx.fillStyle='#E0B66E';ctx.fillText(no,rx+7,y);
      ctx.fillStyle='#E5E7EB';ctx.fillText(nm,Math.round(rx+7+wNo+5),y);
      if(roleTag){
        ctx.fillStyle=iff.col;
        ctx.fillText(roleTag,Math.round(rx+7+wNo+5+wNm+6),y);
      }
      if(resTag){
        ctx.fillStyle='#D4A862';
        ctx.fillText(resTag,Math.round(rx+7+wNo+5+wNm+wRole+2),y);
      }
      ctx.restore();
      return y;
    }

    /* 任务目标高亮（2026-11-02 重做）：**红色包边沿物体轮廓 + 呼吸闪烁**。
       做法：把该掩体的家具贴图按屏上尺寸画进离屏画布 → alpha 膨胀 → 减去原图，
       得到一条严格沿轮廓的"环"，染红后叠绘在物体上。
       这就是 Blender Freestyle 描边在运行时的等价实现：
       不新开烘焙描边通道 —— 把 59 件家具重新烘一条会把地图迭代锁死，运行时轮廓对地图改动免疫。
       缓存按「贴图 + 屏幕尺寸 + 线宽」为键，只在缩放/尺寸变化时重建。 */
    const OUTLINE={};
    function coverOutline(im,w,h,px){
      const key=(im.src||'')+'|'+Math.round(w)+'x'+Math.round(h)+'|'+px;
      if(Object.prototype.hasOwnProperty.call(OUTLINE,key))return OUTLINE[key];
      const pad=px*2+2;
      const W=Math.max(8,Math.round(w)+pad*2), H=Math.max(8,Math.round(h)+pad*2);
      const base=document.createElement('canvas');base.width=W;base.height=H;
      base.getContext('2d').drawImage(im,pad,pad,w,h);
      const dil=document.createElement('canvas');dil.width=W;dil.height=H;
      const dg=dil.getContext('2d');
      for(let a=0;a<8;a++){
        const ang=a*Math.PI/4;
        dg.drawImage(base,Math.cos(ang)*px,Math.sin(ang)*px);
      }
      dg.globalCompositeOperation='destination-out';
      dg.drawImage(base,0,0);                       /* 挖掉本体 → 只剩外环 */
      dg.globalCompositeOperation='source-in';
      dg.fillStyle='#FF4B3E';                       /* 环染色：任务红 */
      dg.fillRect(0,0,W,H);
      const rec={c:dil,pad:pad};
      OUTLINE[key]=rec;
      return rec;
    }
    function drawTaskCoverFlash(cov,alpha){
      const s=VIEW.s;
      const x0=SX(cov.x+cov.w/2), y1=SY(cov.y+cov.h);
      const im=IMG['fu_'+furnSprite(cov.kind)];
      if(ready(im)){
        /* 红框按掩体矩形（家具占地）描边，不再按精灵宽高比缩放——
           货架这类高瘦家具（1.4×6.9）配方正精灵时，旧算法只框到底部一小段，
           任务点（常在货架中部）飘在框外，看起来"任务和红框离得远"。 */
        const w=cov.w*s, h=cov.h*s;
        const lay=coverOutline(im,w,h,Math.max(2,Math.round(s*0.11)));
        ctx.save();
        ctx.globalAlpha=Math.max(0,Math.min(1,alpha));
        ctx.globalCompositeOperation='lighter';
        ctx.drawImage(lay.c,x0-w/2-lay.pad,y1-h-lay.pad);
        ctx.restore();
        G.gfx.coverFlashes++;
        return;
      }
      const x=SX(cov.x+cov.w/2),y=SY(cov.y+cov.h/2);
      const rr=(Math.max(cov.w,cov.h)/2+0.5)*s;
      const rad=ctx.createRadialGradient(x,y,0,x,y,rr);
      rad.addColorStop(0,'rgba(255,75,62,'+alpha.toFixed(2)+')');
      rad.addColorStop(1,'rgba(255,75,62,0)');
      ctx.fillStyle=rad;ctx.beginPath();ctx.arc(x,y,rr,0,7);ctx.fill();
    }

    /* 本人任务标记：画在迷雾之上，当前任务带名称，其余剩余任务只留金色脉冲 */
    function drawTaskMarkers(T,myLeft){
      if(!myLeft||!myLeft.length)return;
      const s=VIEW.s;
      const me=G.me;
      for(let k=0;k<myLeft.length;k++){
        const p=M.points[myLeft[k]]; if(!p)continue;
        const x=Math.round(SX(p.x)), y=Math.round(SY(p.y)), cur=k===0&&!G.designMode;
        const pulse=0.5+0.5*Math.sin(T*(cur?4.6:3.0)+p.x);
        const distMe=me?Math.hypot((me.x||0)-p.x,(me.y||0)-p.y):99;

        /* 优先锁定所属真实设备掩体，用红色闪烁轮廓包裹整个设备外框 */
        let cov=M.cover.find(c=>p.x>=c.x-.25&&p.x<=c.x+c.w+.25&&p.y>=c.y-.25&&p.y<=c.y+c.h+.25);
        if(!cov){
          let best=1e9;
          for(const c of M.cover){
            if(c.room!==p.room)continue;
            const dx=Math.max(c.x-p.x,p.x-(c.x+c.w),0);
            const dy=Math.max(c.y-p.y,p.y-(c.y+c.h),0);
            const d=Math.hypot(dx,dy);
            if(d<best&&d<=2.5){best=d;cov=c;}
          }
        }
        ctx.save();
        if(cov){
          drawTaskCoverFlash(cov,cur?0.48+0.48*pulse:0.20+0.18*pulse);
        }else{
          /* 无贴合掩体时：用红色闪烁工业矩形轮廓框包裹任务设备区（不再画抖动虚线圆或菱形） */
          const rw=Math.round((cur?1.35:1.05)*s), rh=Math.round((cur?1.05:0.85)*s);
          const rx=Math.round(x-rw/2), ry=Math.round(y-rh/2);
          ctx.fillStyle='rgba(235,54,44,'+(cur?(0.08+0.09*pulse):0.05).toFixed(3)+')';
          ctx.fillRect(rx,ry,rw,rh);
          ctx.strokeStyle='rgba(255,68,56,'+(cur?(0.55+0.42*pulse):0.38).toFixed(3)+')';
          ctx.lineWidth=cur?2.0:1.3;
          ctx.strokeRect(rx+0.5,ry+0.5,rw-1,rh-1);
        }

        /* 红色平滑呼吸向下指引箭头（近距已弹出 [E] 交互胶囊时隐藏箭头，只留设备红框闪烁，杜绝同点重叠） */
        const boxTopY=cov?Math.round(SY(cov.y)):Math.round(y-0.55*s);
        const bobPx=Math.round(Math.sin(T*4.0+p.x)*(cur?3.5:2.0));
        const ay=boxTopY-10+bobPx;
        const aw=cur?8:6, ah=cur?10:7;
        if(G.designMode||distMe>2.35){
          ctx.fillStyle='rgba(255,68,56,'+(cur?(0.82+0.18*pulse):0.62).toFixed(3)+')';
          ctx.strokeStyle='rgba(12,16,24,0.9)';
          ctx.lineWidth=1.4;
          ctx.beginPath();
          ctx.moveTo(x,ay);
          ctx.lineTo(x-aw,ay-ah);
          ctx.lineTo(x-aw*0.36,ay-ah);
          ctx.lineTo(x-aw*0.36,ay-ah-(cur?7:5));
          ctx.lineTo(x+aw*0.36,ay-ah-(cur?7:5));
          ctx.lineTo(x+aw*0.36,ay-ah);
          ctx.lineTo(x+aw,ay-ah);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        /* 仅在主任务且玩家尚未进入 [E] 交互提示范围时显示精简短名，杜绝重复标注 */
        if(cur&&distMe>2.35){
          const label=p.label;
          ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          const tw=Math.ceil(ctx.measureText(label).width+14), ly=Math.round(ay-ah-18);
          const lx0=Math.round(x-tw/2), ly0=ly-9;
          ctx.fillStyle='rgba(14,18,26,.88)';
          ctx.fillRect(lx0,ly0,tw,18);
          ctx.strokeStyle='rgba(255,86,74,.78)';ctx.lineWidth=1;
          ctx.strokeRect(lx0+0.5,ly0+0.5,tw-1,17);
          ctx.fillStyle='#F3F6FA';ctx.fillText(label,x,ly);
        }
      }
    }

    /* 刀者红身：把行走图整张染红后按帧复用，避免每帧重绘 */
    const TINT_SHEETS={};
    const BASE_DARK_IMG=(function(){
      if(typeof Image==='undefined')return null;
      const im=new Image();
      im.src='assets/scene/v4/base-dark.webp';
      return im;
    })();
    /* 走廊随机掩体墙贴图预加载（唯一真源 corr-bulkhead.webp） */
    const CORR_WALL_IMGS=(function(){
      if(typeof Image==='undefined')return {};
      const out={};
      const bh=new Image();
      bh.src='assets/scene/v4/facility/corr-bulkhead.webp';
      out.bulkhead=bh;
      return out;
    })();
    /* 15 名船员四向持枪射击精灵表（8列×4行：down/up/left/right）：移交 SKAssets Tier 2 后台预加载，绘制时按需兜底 */
    const CREW_RIFLE_4DIR=(function(){
      if(typeof Image==='undefined')return {};
      const out={};
      for(let i=1;i<=15;i++){
        (function(idx){
          const pad=String(idx).padStart(2,'0');
          const key='crew_rifle_'+pad;
          const src='assets/fx/crew-rifle-'+pad+'.webp';
          let localIm=null;
          Object.defineProperty(out, idx, {
            enumerable: true,
            get: function(){
              if(global.SKAssets && global.SKAssets.IMG && global.SKAssets.IMG[key]) return global.SKAssets.IMG[key];
              if(global.SKAssets && typeof global.SKAssets.loadOptional==='function') return global.SKAssets.loadOptional(key, src);
              if(!localIm){ localIm=new Image(); localIm.src=src; }
              return localIm;
            }
          });
        })(i);
      }
      return out;
    })();
    /* 现成透明真枪贴图（方案 A：手枪及非开枪常态兜底，不替换原角色本体） */
    const WEAPON_RIFLE_IMG=(function(){
      if(typeof Image==='undefined')return null;
      const im=new Image();
      im.src='assets/ui/rifle-icon.webp';
      return im;
    })();
    const WEAPON_PISTOL_IMG=(function(){
      if(typeof Image==='undefined')return null;
      const im=new Image();
      im.src='assets/icon-gun.webp';
      return im;
    })();
    /* 掩体与走廊墙的快速射线检测 + 烟雾/火圈可见多边形裁剪（与 @combat-physics 遮挡规则一致） */
    const _WALKABLE_COVER={rug:1,carpet:1,pond:1,floor:1,mat:1,grate:1};
    function _rayHitsAABB(x0,y0,x1,y1,rx,ry,rw,rh){
      const dx=x1-x0, dy=y1-y0;
      let tmin=0, tmax=1;
      if(Math.abs(dx)<1e-8){
        if(x0<rx||x0>rx+rw)return false;
      }else{
        let t1=(rx-x0)/dx, t2=(rx+rw-x0)/dx;
        if(t1>t2){const tmp=t1;t1=t2;t2=tmp;}
        if(t1>tmin)tmin=t1;
        if(t2<tmax)tmax=t2;
        if(tmin>tmax)return false;
      }
      if(Math.abs(dy)<1e-8){
        if(y0<ry||y0>ry+rh)return false;
      }else{
        let t1=(ry-y0)/dy, t2=(ry+rh-y0)/dy;
        if(t1>t2){const tmp=t1;t1=t2;t2=tmp;}
        if(t1>tmin)tmin=t1;
        if(t2<tmax)tmax=t2;
        if(tmin>tmax)return false;
      }
      return tmin<=tmax&&tmax>=0&&tmin<=1;
    }
    function _coverBlocksRay(x0,y0,x1,y1){
      if(G&&typeof G.coverBlocksRay==='function')return !!G.coverBlocksRay(x0,y0,x1,y1);
      if(M&&M.cover){
        for(let i=0;i<M.cover.length;i++){
          const c=M.cover[i];
          if(!c||_WALKABLE_COVER[c.kind]||c.walkable)continue;
          if(_rayHitsAABB(x0,y0,x1,y1,c.x,c.y,c.w,c.h))return true;
        }
      }
      const cw=(global.SKCorridorCover&&SKCorridorCover.getWalls)?SKCorridorCover.getWalls():null;
      if(cw&&cw.length){
        for(let i=0;i<cw.length;i++){
          const w=cw[i];
          if(_rayHitsAABB(x0,y0,x1,y1,w.x,w.y,w.w,w.h))return true;
        }
      }
      return false;
    }
    function clipZoneByCover(targetCtx,wx,wy,wr){
      const c=targetCtx||ctx;
      const rad=Math.max(0.2,Number(wr)||2.4);
      const N=64;
      const step=Math.max(0.14,rad/18);
      c.beginPath();
      for(let i=0;i<N;i++){
        const ang=(i/N)*Math.PI*2;
        const ca=Math.cos(ang), sa=Math.sin(ang);
        let hitT=rad;
        for(let t=step;t<=rad+1e-4;t+=step){
          const tt=Math.min(rad,t);
          const px=wx+ca*tt, py=wy+sa*tt;
          if((losWalls&&!losWalls(wx,wy,px,py))||_coverBlocksRay(wx,wy,px,py)){
            hitT=Math.max(0.08,tt-step*0.45);
            break;
          }
        }
        const sx=SX(wx+ca*hitT), sy=SY(wy+sa*hitT);
        if(i===0)c.moveTo(sx,sy); else c.lineTo(sx,sy);
      }
      c.closePath();
      c.clip();
    }
    function tintedSheet(im){
      if(!im||!im.src)return null;
      const hit=TINT_SHEETS[im.src];
      if(hit)return hit;
      try{
        const c=document.createElement('canvas');
        c.width=im.naturalWidth||im.width;
        c.height=im.naturalHeight||im.height;
        const g=c.getContext('2d');
        g.drawImage(im,0,0);
        g.globalCompositeOperation='source-atop';
        g.fillStyle='rgba(255,38,28,0.62)';
        g.fillRect(0,0,c.width,c.height);
        TINT_SHEETS[im.src]=c;
        return c;
      }catch(e){return null;}
    }

    function draw(dt){
      G=R.getG(); if(!G)return;
      if(R.getDpr)dpr=R.getDpr();
      const T=(G.paused&&G.pauseT)?G.pauseT:performance.now()/1000;
      const d=dt||1/60;
      if(G.camView){drawCams(T);return;}
      updateCamera();
      if(global.SKHullBg&&SKHullBg.drawBackground){
        SKHullBg.drawBackground(ctx,{
          width:innerWidth,height:innerHeight,camX:VIEW.cx,camY:VIEW.cy,
          boundsW:M.bounds.w,boundsH:M.bounds.h,
          blackout:G.lightState===2,alpha:G.lightState===2?0.48:0.96
        });
      }else{
        ctx.fillStyle=G.lightState===2?'#090D14':'#121A26';
        ctx.fillRect(0,0,innerWidth,innerHeight);
      }
      /* 画面微抖动（2026-12-20）：大面积横扫等重击触发 */
      let _shaked=false;
      if((G._shakeT||0)>0){
        G._shakeT=Math.max(0,G._shakeT-d);
        const _mag=(G._shakeMag||4)*(G._shakeT/Math.max(0.05,G._shakeDur||0.22));
        ctx.save();
        ctx.translate((Math.random()*2-1)*_mag,(Math.random()*2-1)*_mag);
        _shaked=true;
      }
      const me=G.me;
      const base=rtImg('base');
      if(mapReady(base)){
        /* 唯一真源：先绘 2.5D 船壳南向下沿与深空落影 → 紧致裁剪 11 舱室+miter 走廊 → 底图 → 走廊内壁 AO 纵深 */
        const isBlackout=(G.lightState===2);
        if(global.SKHullBg&&SKHullBg.drawShipUndercut){
          SKHullBg.drawShipUndercut(ctx,M,SX,SY,VIEW.s,isBlackout);
        }
        ctx.save();
        if(global.SKHullBg&&SKHullBg.traceShipClipPath){
          SKHullBg.traceShipClipPath(ctx,M,SX,SY);
          ctx.clip();
        }
        const hasDark=!!(BASE_DARK_IMG&&BASE_DARK_IMG.complete&&BASE_DARK_IMG.naturalWidth>0);
        if(isBlackout&&hasDark){
          /* 断电时直接绘制高反差深黑暗舱底图，真正拉开明暗物理反差 */
          ctx.drawImage(BASE_DARK_IMG,SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
        }else{
          ctx.drawImage(base,SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
          /* 非全船断电但走廊熄灯：仅裁剪走廊区域绘制深暗底图 */
          if(!G.corrLit&&global.SKHullBg&&SKHullBg.traceCorridorsPath){
            ctx.save();
            SKHullBg.traceCorridorsPath(ctx,M,SX,SY,0.26,0.85);
            ctx.clip();
            if(hasDark){
              ctx.drawImage(BASE_DARK_IMG,SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
              ctx.fillStyle='rgba(2,5,11,.22)';
              ctx.fillRect(SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
            }else{
              ctx.fillStyle='rgba(2,5,11,.68)';
              ctx.fill();
            }
            ctx.restore();
          }
          for(const r of M.rooms){
            if(G.lit[r.id])continue;
            ctx.save();
            ctx.beginPath();
            r.poly.forEach((p,i)=>i?ctx.lineTo(SX(p[0]),SY(p[1])):ctx.moveTo(SX(p[0]),SY(p[1])));
            ctx.closePath();
            ctx.clip();
            if(hasDark){
              ctx.drawImage(BASE_DARK_IMG,SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
              ctx.fillStyle='rgba(2,5,11,.28)';
              ctx.fillRect(SX(r.rect[0]),SY(r.rect[1]),r.rect[2]*VIEW.s,r.rect[3]*VIEW.s);
            }else{
              ctx.fillStyle='rgba(2,5,11,.72)';ctx.fill();
            }
            ctx.restore();
          }
        }
        if(global.SKHullBg&&SKHullBg.drawCorridorRealism){
          SKHullBg.drawCorridorRealism(ctx,M,SX,SY,VIEW.s,isBlackout);
        }
        ctx.restore();
        /* 写实舱室专属色温顶光池 / 断电应急红光反光 */
        if(global.SKPbrLight&&SKPbrLight.drawRoomAtmosphere){
          SKPbrLight.drawRoomAtmosphere(ctx,M,G.lit,G.lightState===2,SX,SY,VIEW.s,T);
        }
      }else drawLegacyMap();
      drawCorridorLights(T);
      drawFacilities(T);
      drawPipes(T);
      drawReqTable(T);
      drawDoors(T);
      /* 走廊每局随机掩体墙（绘制在地板/门之后、角色之前；无 getImageData） */
      if(global.SKCorridorCover&&SKCorridorCover.draw){
        SKCorridorCover.draw(ctx,SX,SY,VIEW.s,CORR_WALL_IMGS);
      }
      /* 不再绘制持久弹孔贴花（瞬态 wallImpact 命中特效仍由 drawFx 完整渲染） */
      if(G.decals&&G.decals.length)G.decals.length=0;
      /* R3 角色纯表现计时统一步进（受击闪白 / 倒地动画） */
      if(G.agents){
        for(let ai=0;ai<G.agents.length;ai++){
          const ag=G.agents[ai];
          if(!ag)continue;
          if((ag._hitFlashT||0)>0)ag._hitFlashT=Math.max(0,ag._hitFlashT-d);
          if((ag._knockDownT||0)>0)ag._knockDownT=Math.max(0,ag._knockDownT-d);
          if((ag._landRingT||0)>0)ag._landRingT=Math.max(0,ag._landRingT-d);
          if(!(G.brawlMode||G.extMode)&&(ag._hpHitT||0)>0)ag._hpHitT=Math.max(0,ag._hpHitT-d);
        }
      }
      /* 自己的任务：设计者模式 26 点全算自己的（地面暗点分支自然一个都不剩） */
      const myLeft=G.designMode?M.points.map((p,i)=>i):me.tasks.slice(me.tIdx);
      paintRoomLabels();
      paintTaskDots(myLeft);
      paintDamageAlerts(T);
      /* 玩家异形的破坏目标：紫色虚线指引到舱室 */
      if(me.alien&&me.alive&&!me.sabUsed&&G.sabTarget){
        const t=G.sabTarget;
        ctx.save();
        ctx.strokeStyle='rgba(168,150,255,'+(0.4+0.3*Math.sin(T*4)).toFixed(2)+')';
        ctx.lineWidth=2;ctx.setLineDash([7,6]);ctx.lineDashOffset=-T*16;
        ctx.beginPath();ctx.arc(SX(t.x),SY(t.y),1.9*VIEW.s,0,7);ctx.stroke();
        ctx.restore();
        ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.lineWidth=3;ctx.strokeStyle='rgba(10,6,20,.85)';
        ctx.strokeText('目标 · '+roomNameById(t.room),SX(t.x),SY(t.y)-2.3*VIEW.s);
        ctx.fillStyle='#C9BCFF';ctx.fillText('目标 · '+roomNameById(t.room),SX(t.x),SY(t.y)-2.3*VIEW.s);
      }
      if(G.tutorialMode&&G.tutTarget){
        const tt=G.tutTarget;
        if(!tt.noRing){
          ctx.save();
          ctx.strokeStyle='rgba(240,198,116,'+(0.5+0.35*Math.sin(T*5)).toFixed(2)+')';
          ctx.lineWidth=2.5;ctx.setLineDash([8,5]);ctx.lineDashOffset=-T*18;
          ctx.beginPath();ctx.arc(SX(tt.x),SY(tt.y),1.4*VIEW.s,0,7);ctx.stroke();
          ctx.restore();
          ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.lineWidth=3.5;ctx.strokeStyle='rgba(8,10,16,.9)';
          const ttx=Math.round(SX(tt.x)), tty=Math.round(SY(tt.y)-1.8*VIEW.s);
          ctx.strokeText('训练目标 · '+tt.label,ttx,tty);
          ctx.fillStyle='#F0C674';ctx.fillText('训练目标 · '+tt.label,ttx,tty);
        }
        /* 人物脚下指示箭头：紧贴玩家脚底指向目标方向 */
        const dx=tt.x-me.x, dy=tt.y-me.y, dist=Math.hypot(dx,dy);
        if(dist>1.1){
          const ang=Math.atan2(dy,dx);
          const arR=0.78*VIEW.s, ax=SX(ixOf(me))+Math.cos(ang)*arR, ay=SY(iyOf(me))+Math.sin(ang)*arR;
          ctx.save();
          ctx.translate(ax,ay);ctx.rotate(ang);
          ctx.fillStyle='#F0C674';ctx.strokeStyle='rgba(8,10,16,.92)';ctx.lineWidth=2.5;
          ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-6,-6.5);ctx.lineTo(-2.5,0);ctx.lineTo(-6,6.5);ctx.closePath();
          ctx.stroke();ctx.fill();
          ctx.restore();
          ctx.font='600 10.5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.strokeStyle='rgba(8,10,16,.9)';ctx.lineWidth=3;
          const dtx=Math.round(ax), dty=Math.round(ay+13);
          ctx.strokeText(dist.toFixed(1)+'格',dtx,dty);
          ctx.fillStyle='#FFE0A3';ctx.fillText(dist.toFixed(1)+'格',dtx,dty);
        }
      }
      // 靠近可交互物：W 收集所有选项，多项时提示打开交互轮盘
      if(!G.spectMode&&me.alive&&!me.downed&&!me.detained&&(me.stunT||0)<=0&&me.doing<=0&&!G.meet&&!G.over){
        const items=collectInteractions(me);
        const np=nearPoint(me);
        const npMine=!!(np&&myLeft.indexOf(M.points.indexOf(np))>=0);
        const _mobHud=document.documentElement.dataset.mobile==='1';
        if(items.length){
          if(!_mobHud){
            const nearItem=items.slice().sort((a,b)=>
              Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y))[0];
            const _isW=!!(global.SKSettings&&global.SKSettings.get&&global.SKSettings.get().controlMode==='wasd');
            const label=items.length>1?('['+(_isW?'E':'W')+'] 选择交互 · '+items.length+' 项'):items[0].pill;
            /* 挂在角色身上的交互提示（如伏击手「破坏当前舱室电源」）用插值坐标，避免随移动颤动 */
            const _ipx=nearItem.agent?SX(ixOf(nearItem.agent)):SX(nearItem.x);
            const _ipy=nearItem.agent?SY(iyOf(nearItem.agent)):SY(nearItem.y);
            pill(label,_ipx,_ipy-2.4*VIEW.s,nearItem.accent,nearItem.fg);
          }
        }else if(np&&!npMine){
          pill('设备没有响应',SX(np.x),SY(np.y)-2.4*VIEW.s,'rgba(120,130,145,.5)','#8A94A3');
        }
      }
      // 尸体提示：报告 / 搜尸 / 拖拽 / 施救；濒死自救提示（手机端由右侧触控键承接，不画键盘字母条）
      if(document.documentElement.dataset.mobile!=='1'&&!G.spectMode&&me.alive&&!G.meet&&!G.over&&me.doing<=0){
        if(me.downed&&me.medkit>0&&me.draggedBy==null){
          const srDur=(SKSanity&&SKSanity.STAND&&SKSanity.STAND.selfRevive)||10;
          pill('[F] 使用医疗包自救 '+srDur+'s',SX(ixOf(me)),SY(iyOf(me))-1.15*VIEW.s,'rgba(143,168,107,.88)','#D4E0B8');
        }else if(!me.downed){
          const nb=bodyNear(2.2);
          if(nb){
            const bp=bodyPos(nb);
            if(bp&&visibleAt(bp[0],bp[1])){
              const lbl=nb.alive?'[R] 报告 · [C] 查看伤情 · [X] 收尸 · [F] 施救':'[R] 报告 · [C] 搜尸取物资 · [X] 收尸';
              pill(lbl,SX(bp[0]),SY(bp[1])-1.15*VIEW.s,'rgba(255,176,32,.85)','#FFE0A3');
            }
          }
        }
      }
      // 点击地面提示：一个扩散的圈
      if(G.clickFx){
        G.clickFx.t-=d;
        if(G.clickFx.t<=0)G.clickFx=null;
        else if(G.clickFx.bad){
          /* 禁止符号（2026-11-02）：红色圆圈 + 斜杠，在点击处淡出 —— 
             给"点错了"一个明确的、不需要读字的反馈。 */
          const k=1-G.clickFx.t/0.62, a2=Math.max(0,1-k);
          const x=SX(G.clickFx.x),y=SY(G.clickFx.y),rr=(0.42+0.30*k)*VIEW.s;
          ctx.save();
          ctx.globalAlpha=a2;
          ctx.strokeStyle='#FF6B61';ctx.lineWidth=Math.max(2,0.09*VIEW.s);
          ctx.beginPath();ctx.arc(x,y,rr,0,7);ctx.stroke();
          const dd=rr*0.72;
          ctx.beginPath();ctx.moveTo(x-dd,y-dd);ctx.lineTo(x+dd,y+dd);ctx.stroke();
          ctx.restore();
        }else{
          const k=1-G.clickFx.t/0.55, r=(0.35+0.75*k)*VIEW.s;
          ctx.strokeStyle='rgba(240,198,116,'+(0.7*(1-k)).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.ellipse(SX(G.clickFx.x),SY(G.clickFx.y),r,r*0.55,0,0,7);ctx.stroke();
        }
      }
      // 尸体 / 濒死者：躺倒的行走图 + 血泊（先画，活人叠在上面）
      TAG_RECTS=[];
      G.gfx.crewDrawn=0;   // 本帧画了几个角色：设计者模式必须恒为 0（门禁读它）
      if(!G.designMode)for(const a of G.agents){
        const bp=bodyPos(a); if(!bp)continue;
        if(!visibleAt(bp[0],bp[1]))continue;
        const x=SX(bp[0]),y=SY(bp[1]);
        /* 热点争夺模式：遗体倒地后直接显示为可走过自动拾取的战术子弹包 */
        if(G.extMode==='control'){
          if(a._ammoLooted)continue;
          const s=VIEW.s;
          const pulse=0.5+0.5*Math.sin(T*4.5+a.i);
          ctx.save();
          // 柔和琥珀呼吸光圈（提醒玩家可直接走过去自动补弹）
          ctx.strokeStyle='rgba(245,198,90,'+(0.42+0.36*pulse).toFixed(2)+')';
          ctx.fillStyle='rgba(245,198,90,0.10)';
          ctx.lineWidth=1.6;
          ctx.beginPath();ctx.ellipse(x,y+0.04*s,0.52*s,0.28*s,0,0,7);ctx.fill();ctx.stroke();
          // 战术子弹箱底座与盖板
          const bob=Math.sin(T*3.5+a.i)*0.03*s;
          const bw=0.56*s, bh=0.36*s, bx=x-bw/2, by=y-bh/2-0.08*s+bob;
          ctx.fillStyle='#242B22';
          ctx.strokeStyle='#D4A862';
          ctx.lineWidth=1.4;
          ctx.beginPath();drawCutRect(ctx,bx,by,bw,bh,0.05*s);ctx.fill();ctx.stroke();
          // 军绿色顶盖斜带
          ctx.fillStyle='#4D5D3F';
          ctx.fillRect(bx+0.03*s,by+0.03*s,bw-0.06*s,bh*0.42);
          // 3 发黄铜子弹图标
          for(let bi=0;bi<3;bi++){
            const ux=x+(bi-1)*0.12*s;
            ctx.fillStyle='#F2C14E';
            ctx.fillRect(ux-0.032*s,by+0.13*s,0.064*s,0.16*s);
            ctx.fillStyle='#FFF2B2';
            ctx.beginPath();ctx.arc(ux,by+0.13*s,0.032*s,Math.PI,0);ctx.fill();
          }
          // 顶部简明小标签
          ctx.font='700 9.5px system-ui';
          ctx.textAlign='center';
          ctx.textBaseline='middle';
          ctx.fillStyle='#FDE68A';
          ctx.fillText('子弹包',x,by-0.18*s);
          ctx.restore();
          continue;
        }
        const kdDur=a._knockDownDur||0.36;
        const kdRem=a._knockDownT||0;
        const fallP=(kdDur>0&&kdRem>0)?(1-Math.pow(kdRem/kdDur,2)):1;
        const fallDir=a._fallDir||1;
        const rotAng=fallP*(-Math.PI/2*fallDir);
        const dropY=-0.38*VIEW.s*(1-fallP);
        if(a.downed&&kdRem<=0&&!a._landFxDone&&a._knockDownDur>0){
          a._landFxDone=true;
          a._landRingT=0.28;
        }
        ctx.fillStyle=a.alive?'rgba(150,26,26,.30)':'rgba(110,12,12,.42)';
        ctx.beginPath();ctx.ellipse(x,y,0.62*VIEW.s*fallP,0.34*VIEW.s*fallP,0,0,7);ctx.fill();
        if((a._landRingT||0)>0){
          const lp=1-a._landRingT/0.28;
          ctx.save();
          ctx.strokeStyle='rgba(190,42,38,'+(0.62*(1-lp)).toFixed(2)+')';
          ctx.lineWidth=2.0;
          ctx.beginPath();ctx.ellipse(x,y,(0.45+0.68*lp)*VIEW.s,(0.22+0.34*lp)*VIEW.s,0,0,7);ctx.stroke();
          ctx.restore();
        }
        const im=IMG['cr_'+((a.i%15)+1)];
        if(ready(im)){
          const cw=(im.naturalWidth||384)/4,ch=(im.naturalHeight||800)/5;
          const w=1.05*VIEW.s,h=w*ch/cw;
          ctx.save();ctx.translate(x,y+dropY);ctx.rotate(rotAng);
          ctx.globalAlpha=a.alive?0.92:0.62;
          ctx.drawImage(im,0,2*ch,cw,ch,-w/2,-h/2,w,h);
          if((a._hitFlashT||0)>0){
            ctx.globalCompositeOperation='lighter';
            ctx.globalAlpha=Math.min(0.65,(a._hitFlashT/0.18)*0.65);
            ctx.fillStyle='rgba(255,248,232,0.7)';
            ctx.beginPath();ctx.arc(0,0,w*0.42,0,7);ctx.fill();
          }
          ctx.restore();ctx.globalAlpha=1;
        }
        if(a.alive){
          const k=0.5+0.5*Math.sin(T*6);
          ctx.strokeStyle='rgba(224,87,79,'+(0.45+0.4*k).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x,y,0.68*VIEW.s,0,7);ctx.stroke();
        }else{
          ctx.strokeStyle='rgba(200,210,225,.28)';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.arc(x,y,0.7*VIEW.s,0,7);ctx.stroke();
        }
        if(!G.dev&&!G.spectMode&&!G.revealAll)drawNameTag(a,Math.round(x),Math.round(y-0.62*VIEW.s),!G.spectMode&&a.i===G.me.i);
        if(a.alive&&a.doing>0)drawWork(a,T);
        if(a.act&&a.act.kind==='hurt'){
          const hk=1-Math.max(0,a.act.t)/a.act.dur;
          ctx.strokeStyle='rgba(255,90,80,'+(0.8*hk).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x,y,(0.55+0.8*(1-hk))*VIEW.s,0,7);ctx.stroke();
        }
      }
      // 活人：按 Y 轴升序绘制（近处自然遮挡远处，解决人多前后穿模）+ 高刷插值坐标
      const _rx=ixOf,_ry=iyOf;
      const _aliveDraw=G.designMode?[]:G.agents.filter(a=>a.alive&&!a.downed&&(a===me||canSee(a)))
        .sort((u,v)=>(_ry(u)-_ry(v))||(u.i-v.i));
      for(const a of _aliveDraw){
        G.gfx.crewDrawn++;
        const ax=_rx(a), ay=_ry(a);
        const im=IMG['cr_'+((a.i%15)+1)];
        const off=actOffset(a);
        const acting=a.act&&(a.act.kind==='stab'||a.act.kind==='shoot');
        /* 阵营/敌我脚底光环（严格对齐物理碰撞半径 R = 0.30 格，脚底中心与物理坐标 (ax, ay) 精准重合） */
        const _agentR=(global.SKGeo&&global.SKGeo.AGENT_R)||0.30;
        ctx.save();
        if(!(global.SKPbrLight&&SKPbrLight.drawVolumetricCrew)){
          ctx.fillStyle='rgba(0,0,0,.34)';
          ctx.beginPath();ctx.ellipse(SX(ax),SY(ay),_agentR*VIEW.s,_agentR*0.44*VIEW.s,0,0,7);ctx.fill();
        }
        {
          const iff=iffOf(a);
          if(iff&&iff.ring&&(G.brawlMode||G.extMode||iff.kind==='me'||iff.kind==='mate')){
            const pulse=(iff.kind==='foe'||iff.kind==='vip')?(1+0.07*Math.sin(T*6+a.i)):1;
            const rx=(_agentR+0.06)*VIEW.s*pulse, ry=(_agentR*0.48+0.02)*VIEW.s*pulse;
            ctx.strokeStyle=iff.ring;
            ctx.lineWidth=(iff.kind==='vip'||iff.kind==='me')?2.2:1.9;
            ctx.beginPath();ctx.ellipse(SX(ax),SY(ay),rx,ry,0,0,7);ctx.stroke();
            if(iff.kind==='foe'||iff.kind==='ally'||iff.kind==='vip'){
              ctx.fillStyle=iff.kind==='foe'?'rgba(255,77,79,.16)':(iff.kind==='vip'?'rgba(240,198,116,.20)':'rgba(56,189,248,.14)');
              ctx.fill();
            }
          }
        }
        ctx.restore();
        /* 2.5D 背后武器层：朝上瞄准时先于角色本体绘制在肩侧后方，自然遮挡绝不穿身 */
        drawWeapon(a,T,'back');
        const _r4Im=CREW_RIFLE_4DIR[(a.i%15)+1];
        const _isRifleModeHold=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G))
          &&!(G.brawlMode&&!G.bioMode&&a.alien)&&!(G.bioMode&&a.alien)&&((a._weaponSlot||1)!==2);
        const _isRifleShot=!!(a.act&&a.act.kind==='shoot'&&((a._weaponSlot||1)!==2));
        if((_isRifleShot||_isRifleModeHold)&&ready(_r4Im)){
          const rCols=8, rRows=4;
          const rfw=(_r4Im.naturalWidth||1536)/rCols, rfh=(_r4Im.naturalHeight||1024)/rRows;
          const angHold=_isRifleShot
            ?(a.act.ang!=null?a.act.ang:dirAng(a))
            :(a._ads?(a===me&&!G.spectMode&&G.aimX!=null?Math.atan2(G.aimY-a.y,G.aimX-a.x):(a.aim!=null?a.aim:dirAng(a)))
              :(a.moving?dirAng(a):(a.aim!=null?a.aim:dirAng(a))));
          /* CREW_RIFLE_4DIR 固定为 4 行：Row 0=down, Row 1=up, Row 2=left, Row 3=right（不复用 5 行行走图的 ROW 表） */
          const _rc=Math.cos(angHold), _rs=Math.sin(angHold);
          const safeRow=(Math.abs(_rc)>=Math.abs(_rs))?(_rc<0?2:3):(_rs>0?0:1);
          let rFr=1; /* 常态瞄准/端枪：使用视频第 1 帧（双手托枪瞄准，无枪口焰） */
          if(_isRifleShot){
            const p=Math.max(0,Math.min(0.999,(a.act.t||0)/Math.max(0.05,a.act.dur||0.18)));
            rFr=2+Math.min(4,Math.floor(p*5)); /* 开火瞬间：第 2..6 帧（枪口焰+后坐+复位） */
          }
          const rw=1.36*VIEW.s, rh=rw*(rfh/rfw);
          const footX=SX(ax)+(off?off.x:0), footY=SY(ay)+(off?off.y:0);
          const _stridePhase=a.moving?(T*(a._ads?8.2:10.5)+a.i*1.7):0;
          const _strideAmt=a.moving?Math.abs(Math.sin(_stridePhase)):0;
          const srcX=rFr*rfw, srcY=safeRow*rfh;
          const drawRiflePose=function(targetCtx, bx, by, bw, bh){
            if(a.moving){
              /* 边走边持枪/开枪：基于同一精灵表精确腰线与腿缝的真双腿迈步动画（零色差、零断手） */
              const mAng=dirAng(a);
              const dotMA=Math.cos(mAng)*_rc+Math.sin(mAng)*_rs;
              const phaseDir=(dotMA<-0.2)?-1:1; /* 倒退架枪时腿部自然向后迈步 */
              const phase=T*(a._ads?8.2:10.5)*phaseDir+a.i*1.7;
              const s1=Math.sin(phase), s2=-s1;
              const waistFrac=148/256, ovFrac=6/256;
              const splitFracs=[89/192,85/192,95/192,90/192];
              const sxFrac=splitFracs[safeRow]||0.47;
              const legSyFrac=waistFrac-ovFrac, legShFrac=1-legSyFrac;
              const sLegY=srcY+rfh*legSyFrac, sLegH=rfh*legShFrac;
              const dLegY=by+bh*legSyFrac, dLegH=bh*legShFrac;
              const sLeftW=rfw*sxFrac, sRightW=rfw*(1-sxFrac);
              const dLeftW=bw*sxFrac, dRightW=bw*(1-sxFrac);
              if(safeRow===0||safeRow===1){
                /* 正面/背面：双腿交替抬脚迈步 */
                const lLift=Math.max(0,s1), rLift=Math.max(0,s2);
                const lH=dLegH*(1-0.16*lLift), rH=dLegH*(1-0.16*rLift);
                targetCtx.drawImage(_r4Im, srcX, sLegY, sLeftW, sLegH, bx-0.010*bw*lLift, dLegY-0.020*bh*lLift, dLeftW, lH);
                targetCtx.drawImage(_r4Im, srcX+sLeftW, sLegY, sRightW, sLegH, bx+dLeftW+0.010*bw*rLift, dLegY-0.020*bh*rLift, dRightW, rH);
              }else{
                /* 左侧/右侧：以髋关节为轴的双腿前后自然摆动迈步 */
                const pivX=bx+dLeftW, pivY=by+bh*(waistFrac+4/256);
                const swing=s1*0.38; /* ±21.8° 自然步幅 */
                targetCtx.save();
                targetCtx.translate(pivX,pivY);targetCtx.rotate(swing);
                targetCtx.drawImage(_r4Im, srcX, sLegY, sLeftW, sLegH, -dLeftW, dLegY-pivY, dLeftW, dLegH);
                targetCtx.restore();
                targetCtx.save();
                targetCtx.translate(pivX,pivY);targetCtx.rotate(-swing);
                targetCtx.drawImage(_r4Im, srcX+sLeftW, sLegY, sRightW, sLegH, 0, dLegY-pivY, dRightW, dLegH);
                targetCtx.restore();
              }
              /* 上半身（含头、双臂、步枪与枪口焰）随步态微幅起伏并严密覆盖髋部衔接线 */
              const upHFrac=waistFrac+2/256;
              const bob=-Math.abs(s1)*0.016*bh;
              targetCtx.drawImage(_r4Im, srcX, srcY, rfw, rfh*upHFrac, bx, by+bob, bw, bh*upHFrac);
            }else{
              targetCtx.drawImage(_r4Im, srcX, srcY, rfw, rfh, bx, by, bw, bh);
            }
          };
          /* 局部火池暖光探针：靠近燃烧弹时人物下半身泛出自然火光反光 */
          let _fireGlow=0;
          const _fPools=G.modeState&&G.modeState.firePools;
          if(_fPools&&_fPools.length){
            for(let fi=0;fi<_fPools.length;fi++){
              const fp=_fPools[fi];
              if(!fp||(fp.t!=null&&fp.t<=0))continue;
              const fd=Math.hypot(ax-fp.x,ay-fp.y);
              if(fd<4.8){_fireGlow=Math.max(_fireGlow,1-fd/4.8);}
            }
          }
          if(global.SKPbrLight&&SKPbrLight.drawVolumetricCustom){
            const isBo=!!(G.sab&&G.sab.kind==='blackout');
            const aRoom=M.rooms&&M.rooms.find(r=>ax>=r.rect[0]&&ax<=r.rect[0]+r.rect[2]&&ay>=r.rect[1]&&ay<=r.rect[1]+r.rect[3]);
            const isDarkCell=isBo||(aRoom&&G.lit&&!G.lit[aRoom.id]);
            const flObj=(me&&me.alive&&!me.downed&&a!==me)?{x:_rx(me),y:_ry(me),ang:(me.aim!=null?me.aim:0),range:10.5,span:0.82}:null;
            SKPbrLight.drawVolumetricCustom(ctx,function(lctx,lw,lh){
              drawRiflePose(lctx,0,0,lw,lh);
            },footX,footY,rw,rh,{
              scale:VIEW.s, srcW:rfw, srcH:rfh, wx:ax, wy:ay,
              mapData:M, litMap:G.lit, corrLit:!!G.corrLit, isBlackout:isBo, isDark:isDarkCell, flashlight:flObj,
              stride:_strideAmt, footFrac:0.90, shadowFootFrac:0.92,
              aoRadius:_agentR*1.08*VIEW.s, shadowAlpha:0.54, fireGlow:_fireGlow,
              hitFlash:(a._hitFlashT>0?Math.min(1,a._hitFlashT/0.14):0)
            });
          }else{
            const dx=footX-rw*0.5, dy=footY-rh*0.90;
            drawRiflePose(ctx,dx,dy,rw,rh);
          }
        }else if(ready(im)){
          const ch=(im.naturalHeight||800)/5;
          const colsEst=Math.round((im.naturalWidth||384)/(ch*0.6));
          const cols=colsEst>=6?colsEst:4;
          const cw=(im.naturalWidth||384)/cols;
          const w=1.08*VIEW.s,h=w*(ch/cw)*0.82;
          const row=acting?rowForAng(a.act.ang):(a.moving?(ROW[a.dir]||0):2);
          const fr=a.moving?(Math.floor(T*(cols*1.55))%cols):0;
          const walkStride=a.moving?Math.abs(Math.sin(T*7*Math.PI/2)):0;
          const bob=(a.doing>0?Math.sin(T*11)*0.018*VIEW.s:0)-(a.moving?walkStride*0.03*VIEW.s:0);
          const footX=SX(ax)+(off?off.x:0), footY=SY(ay)+(off?off.y:0);
          const dx=footX-w/2;
          const dy=footY-h*0.90+bob;
          if(global.SKPbrLight&&SKPbrLight.drawVolumetricCrew){
            const isBo=!!(G.sab&&G.sab.kind==='blackout');
            const aRoom=M.rooms&&M.rooms.find(r=>ax>=r.rect[0]&&ax<=r.rect[0]+r.rect[2]&&ay>=r.rect[1]&&ay<=r.rect[1]+r.rect[3]);
            const isDarkCell=isBo||(aRoom&&G.lit&&!G.lit[aRoom.id]);
            const flObj=(me&&me.alive&&!me.downed&&a!==me)?{x:_rx(me),y:_ry(me),ang:(me.aim!=null?me.aim:0),range:10.5,span:0.82}:null;
            SKPbrLight.drawVolumetricCrew(ctx,im,fr,row,footX,footY,w,h,{
              scale:VIEW.s, cols:cols, wx:ax, wy:ay,
              mapData:M, litMap:G.lit, corrLit:!!G.corrLit, isBlackout:isBo, isDark:isDarkCell, flashlight:flObj,
              bob:bob, stride:walkStride, aoRadius:_agentR*VIEW.s, shadowAlpha:0.52,
              hitFlash:(a._hitFlashT>0?Math.min(1,a._hitFlashT/0.14):0)
            });
          }else{
            ctx.drawImage(im,fr*cw,row*ch,cw,ch,dx,dy,w,h);
          }
          if(a.redT>0){
            const tim=tintedSheet(im);
            const k=Math.min(1,a.redT/SKSanity.RED_BODY.dur);
            const pulse=0.5+0.35*(0.5+0.5*Math.sin(T*15+a.i));
            if(tim){
              ctx.save();
              ctx.globalAlpha=Math.min(0.86,(0.38+0.34*pulse)*(0.35+0.65*k));
              ctx.drawImage(tim,fr*cw,row*ch,cw,ch,dx,dy,w,h);
              ctx.restore();
            }
            const rg=ctx.createRadialGradient(SX(ax),SY(ay)-0.5*VIEW.s,0,SX(ax),SY(ay)-0.5*VIEW.s,1.15*VIEW.s);
            rg.addColorStop(0,'rgba(255,52,38,'+(0.18*k).toFixed(2)+')');
            rg.addColorStop(1,'rgba(255,52,38,0)');
            ctx.fillStyle=rg;
            ctx.beginPath();ctx.arc(SX(ax),SY(ay)-0.5*VIEW.s,1.15*VIEW.s,0,7);ctx.fill();
            ctx.strokeStyle='rgba(255,92,72,'+(0.45*k+0.2).toFixed(2)+')';ctx.lineWidth=1.6;
            ctx.beginPath();ctx.arc(SX(ax),SY(ay),0.62*VIEW.s,0,7);ctx.stroke();
          }
        }else{
          ctx.beginPath();ctx.arc(SX(ax),SY(ay),5,0,7);
          ctx.fillStyle=a===me?'#F0C674':'#8FA6C0';ctx.fill();
        }
        if(a.doing>0)drawWork(a,T);
        drawWeapon(a,T,'front');
        /* 异形玩家：出刀射程红色虚线半圆（与 inKnifeArc 同源：前方 REACH.knife 格、±90° + losNow）。
           只给玩家自己看，人类玩家不画，避免把“谁有刀”泄露给不该知道的人。 */
        if(a===me&&!G.spectMode&&a.alien&&a.knife>0){
          G.gfx.knifeRings++;
          const kr=SKSanity.REACH.knife||1.5, a0=shotAimAng(a), N=24;
          ctx.save();
          ctx.beginPath();ctx.moveTo(SX(ax),SY(ay));
          for(let i=0;i<=N;i++){
            const ang=a0-Math.PI/2+Math.PI*i/N;
            let t=kr;
            for(let st=0.2;st<=kr;st+=0.2){
              const px=a.x+Math.cos(ang)*st, py=a.y+Math.sin(ang)*st;
              if(!losNow(a.x,a.y,px,py)){t=st;break;}
            }
            ctx.lineTo(SX(ax+Math.cos(ang)*t),SY(ay+Math.sin(ang)*t));
          }
          ctx.closePath();
          ctx.fillStyle='rgba(224,87,79,.08)';ctx.fill();
          ctx.setLineDash([6,5]);ctx.lineDashOffset=-T*20;
          ctx.strokeStyle='rgba(224,87,79,'+(0.42+0.14*(0.5+0.5*Math.sin(T*4))).toFixed(2)+')';
          ctx.lineWidth=1.5;
          ctx.stroke();
          ctx.restore();
        }
        {
          const ch=(im&&im.naturalHeight?im.naturalHeight/5:160);
          const colsEst=(im&&im.naturalWidth)?Math.round(im.naturalWidth/(ch*0.6)):4;
          const cols=colsEst>=6?colsEst:4;
          const cw=(im&&im.naturalWidth?im.naturalWidth/cols:96);
          const sxA=Math.round(SX(ax));
          const topY=Math.round(SY(ay)-(ready(im)?(1.08*VIEW.s*(ch/cw)*0.82)*0.84:0)-6);
          const tagY=(!G.dev&&!G.spectMode&&!G.revealAll)?drawNameTag(a,sxA,topY,!G.spectMode&&a===me):topY;
          /* 连续血条（2026-12-23）：乱斗/生化/写实战术模式下统一绘制 58px 连续血条 + 延迟黄血残影（绿→黄→透明）+ 安全取整数值 */
          if((G.brawlMode||G.extMode)&&a.alive&&!a.downed){
            const HP_CFG=(typeof SKSanity!=='undefined'&&SKSanity.HP)||{base:100,lowFrac:0.35,trailDurSec:0.65,trailGreenFrac:0.38};
            const hpMax=Math.max(1,Math.round(G.extMode?(a._extHpMax||HP_CFG.base):(a._brawlHpMax||HP_CFG.base)));
            const hpRaw=G.extMode?(a._extHp==null?hpMax:a._extHp):(a._brawlHp==null?hpMax:a._brawlHp);
            const hpCur=(typeof SKSanity!=='undefined'&&SKSanity.hpClamp)?SKSanity.hpClamp(hpRaw,hpMax):Math.max(0,Math.min(hpMax,Math.round(hpRaw)));
            const barW=58, barH=6;
            const bx=Math.round(sxA-barW/2);
            const by=Math.round((tagY!=null?tagY:topY)-8-barH-3);
            const iff=iffOf(a);
            const isFoe=!!(iff&&iff.kind==='foe');
            const fillCol=(a._brawlUlt||a._isVip)?'#FBBF24':(isFoe?'#FF5252':'#4ADE80');
            const trailDur=HP_CFG.trailDurSec||0.65;
            // 受击掉血连续过渡残影：扣血段由亮绿渐变至亮黄再平滑淡出消失
            if(a._hpPrev==null||a._hpPrevMax!==hpMax){
              a._hpPrev=hpCur;a._hpPrevMax=hpMax;a._hpTrail=hpCur;a._hpHitT=0;
            }else if(hpCur<a._hpPrev){
              a._hpTrail=Math.max(a._hpTrail||hpCur,a._hpPrev);
              a._hpHitT=trailDur;
              a._hpPrev=hpCur;
            }else if(hpCur>a._hpPrev){
              a._hpPrev=hpCur;a._hpTrail=Math.max(a._hpTrail||hpCur,hpCur);a._hpHitT=0;
            }
            if((a._hpHitT||0)>0){
              a._hpHitT=Math.max(0,a._hpHitT-d);
              if(a._hpHitT<=0)a._hpTrail=hpCur;
            }else if((a._hpTrail||0)>hpCur){
              a._hpTrail=hpCur;
            }
            const curFrac=Math.max(0,Math.min(1,hpCur/hpMax));
            const trailFrac=Math.max(curFrac,Math.min(1,(a._hpTrail||hpCur)/hpMax));
            const hasTrail=(a._hpHitT||0)>0&&trailFrac>curFrac+0.001;
            let trailCol='';
            if(hasTrail){
              const prog=Math.max(0,Math.min(1,1-a._hpHitT/trailDur));
              const gCut=HP_CFG.trailGreenFrac||0.38;
              if(prog<gCut){
                const k=prog/gCut;
                const rCol=Math.round(74+(250-74)*k);
                const gCol=Math.round(222+(204-222)*k);
                const bCol=Math.round(128+(21-128)*k);
                trailCol='rgb('+rCol+','+gCol+','+bCol+')';
              }else{
                const alpha=Math.max(0,1-(prog-gCut)/(1-gCut));
                trailCol='rgba(250,204,21,'+alpha.toFixed(2)+')';
              }
            }
            ctx.save();
            const hitShake=((a._hpHitT||0)>0&&(a._hpHitT>trailDur-0.28))?Math.min(1,(a._hpHitT-(trailDur-0.28))/0.22):0;
            const sbx=bx+(hitShake>0?Math.round(Math.sin(T*78+a.i)*1.5*hitShake):0);
            const sby=by+(hitShake>0?Math.round(Math.cos(T*64+a.i)*1.2*hitShake):0);
            ctx.fillStyle='rgba(14,18,23,.92)';
            ctx.fillRect(sbx-1.5,sby-1.5,barW+3,barH+3);
            const flashEdge=(a._hitFlashT||0)>0||hitShake>0.35;
            ctx.strokeStyle=flashEdge?'#FFFFFF':((a._brawlShield|0)>0?'rgba(212,168,98,.95)':(isFoe?'rgba(255,82,82,.82)':'rgba(154,166,180,.68)'));
            ctx.lineWidth=flashEdge?1.6:1;
            ctx.strokeRect(sbx-1.5,sby-1.5,barW+3,barH+3);
            ctx.fillStyle='rgba(30,41,59,.92)';
            ctx.fillRect(sbx,sby,barW,barH);
            if(hasTrail){
              ctx.fillStyle=trailCol;
              ctx.fillRect(sbx+barW*curFrac,sby,barW*(trailFrac-curFrac),barH);
            }
            if(curFrac>0){
              ctx.fillStyle=fillCol;
              ctx.fillRect(sbx,sby,barW*curFrac,barH);
            }
            // 高血量单位（>100 HP，如进化体/终极人类/博士）叠加极细 100 HP 刻度线
            if(hpMax>100&&hpMax<=600){
              ctx.fillStyle='rgba(8,12,18,.45)';
              for(let tk=100;tk<hpMax;tk+=100){
                ctx.fillRect(sbx+barW*(tk/hpMax),sby,1,barH);
              }
            }
            const dispHp=(typeof SKSanity!=='undefined'&&SKSanity.hpDisplay)?SKSanity.hpDisplay(hpCur,hpMax):Math.round(hpCur);
            ctx.font='700 9px system-ui';ctx.textAlign='left';ctx.textBaseline='middle';
            ctx.fillStyle=isFoe?'#FECACA':'#E2E8F0';
            ctx.fillText(dispHp+'/'+hpMax,sbx+barW+4,Math.round(sby+barH/2));
            ctx.restore();
          }
        }
        /* 低血量微微泛红（2026-12-23 适配连续血）：血量比例 ≤35% 时角色周围泛起柔和呼吸红晕 */
        if((G.brawlMode||G.extMode)&&a.alive&&!a.downed){
          const _hpM=Math.max(1,G.extMode?(a._extHpMax||100):(a._brawlHpMax||100));
          const _hpC=G.extMode?(a._extHp==null?_hpM:a._extHp):(a._brawlHp==null?_hpM:a._brawlHp);
          const _lowCut=(typeof SKSanity!=='undefined'&&SKSanity.HP&&SKSanity.HP.lowFrac)||0.35;
          if(_hpC>0&&(_hpC/_hpM)<=_lowCut){
          const pulse=0.18+0.12*Math.sin(T*6+a.i);
          const rx=SX(ax), ry=SY(ay)-10;
          const r=Math.max(18,0.58*VIEW.s);
          ctx.save();
          const grad=ctx.createRadialGradient(rx,ry,2,rx,ry,r);
          grad.addColorStop(0,'rgba(239,68,68,'+pulse.toFixed(2)+')');
          grad.addColorStop(1,'rgba(239,68,68,0)');
          ctx.fillStyle=grad;
          ctx.beginPath();ctx.arc(rx,ry,r,0,7);ctx.fill();
          ctx.restore();
          }
        }
        /* 终极人类横扫范围红圈（2026-12-20）：始终标示 3 格横扫半径，释放瞬间高亮脉冲 */
        if(G.brawlMode&&G.bioMode&&a._brawlUlt&&a.alive&&!a.downed){
          const BIO=(typeof SKSanity!=='undefined'&&SKSanity.BIO)||{};
          const sRange=BIO.ultSlashRange||3.0;
          const sCD=BIO.ultSlashCD||8;
          const cdLeft=a._brawlUltSlashCD||0;
          const justFired=cdLeft>(sCD-0.38);
          const ready=(cdLeft<=0);
          const rr=sRange*VIEW.s;
          ctx.save();
          if(justFired){
            const k=Math.max(0,(cdLeft-(sCD-0.38))/0.38);
            ctx.fillStyle='rgba(239,68,68,'+(0.28*k).toFixed(2)+')';
            ctx.beginPath();ctx.arc(ax,ay,rr,0,7);ctx.fill();
            ctx.strokeStyle='rgba(248,113,113,'+(0.65+0.35*k).toFixed(2)+')';
            ctx.lineWidth=3.0;
            ctx.beginPath();ctx.arc(ax,ay,rr,0,7);ctx.stroke();
          }else{
            ctx.fillStyle=ready?'rgba(239,68,68,0.06)':'rgba(239,68,68,0.02)';
            ctx.beginPath();ctx.arc(ax,ay,rr,0,7);ctx.fill();
            ctx.strokeStyle=ready?'rgba(248,113,113,0.68)':'rgba(248,113,113,0.28)';
            ctx.lineWidth=ready?1.8:1.2;
            ctx.setLineDash([6,5]);
            ctx.beginPath();ctx.arc(ax,ay,rr,0,7);ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.restore();
        }
        /* 终极人类 / 护送博士 半圆大范围扫射技能范围：按子弹真实可达视线（墙体/掩体/关门遮挡）截断 */
        const _heroBurst=(G.brawlMode&&G.bioMode&&a._brawlUlt&&a._brawlBurst&&a._brawlBurst.left>0)?a._brawlBurst
          :((G.extMode==='escort'&&a._isVip&&a._vipBurst&&a._vipBurst.left>0)?a._vipBurst:null);
        if(_heroBurst&&a.alive&&!a.downed){
          const bRange=(a._isVip&&typeof SKSanity!=='undefined'&&SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort&&SKSanity.MODES_EXT.escort.vipBurstRange)
            ||((typeof SKSanity!=='undefined'&&SKSanity.SHOT&&SKSanity.SHOT.range)||8);
          const wxb=ixOf(a), wyb=iyOf(a);
          const ax=SX(wxb), ay=SY(wyb);
          const baseAng=(a===me&&!G.spectMode)?Math.atan2(G.aimY-a.y,G.aimX-a.x):((_heroBurst.baseAng!=null)?_heroBurst.baseAng:((_heroBurst.ang!=null)?_heroBurst.ang:0));
          const isFull=!!_heroBurst.fullCircle;
          const halfArc=isFull?Math.PI:(Math.PI/2);
          const pulse=0.55+0.35*Math.sin(T*10);
          const rayHit=(ox,oy,dx,dy,maxD)=>{
            let best=maxD;
            const hitSeg=(x1,y1,x2,y2)=>{
              const sx=x2-x1, sy=y2-y1;
              const den=dx*sy-dy*sx;
              if(Math.abs(den)<1e-9)return;
              const t=((x1-ox)*sy-(y1-oy)*sx)/den;
              const u=((x1-ox)*dy-(y1-oy)*dx)/den;
              if(t>0.01&&t<best&&u>=0&&u<=1)best=t;
            };
            if(typeof M!=='undefined'){
              if(M.walls)for(const w of M.walls)hitSeg(w[0][0],w[0][1],w[1][0],w[1][1]);
              if(M.cover)for(const c of M.cover){
                hitSeg(c.x,c.y,c.x+c.w,c.y);
                hitSeg(c.x+c.w,c.y,c.x+c.w,c.y+c.h);
                hitSeg(c.x+c.w,c.y+c.h,c.x,c.y+c.h);
                hitSeg(c.x,c.y+c.h,c.x,c.y);
              }
            }
            if(G.doors){
              const pass=(typeof DOOR_PASS!=='undefined')?DOOR_PASS:0.55;
              for(const d of G.doors){
                const locked=!!(d.locked||(G.roomOut&&G.roomOut[d.room]>0));
                if(!locked&&d.open>pass)continue;
                hitSeg(d.x1,d.y1,d.x2,d.y2);
              }
            }
            return best;
          };
          const RAYS=isFull?56:40;
          const pts=isFull?[]:[[ax,ay]];
          for(let ri=0;ri<=RAYS;ri++){
            const ang=isFull?(ri/RAYS)*(Math.PI*2):(baseAng-halfArc+(ri/RAYS)*(halfArc*2));
            const dx=Math.cos(ang), dy=Math.sin(ang);
            const dist=rayHit(wxb,wyb,dx,dy,bRange);
            pts.push([SX(wxb+dx*dist),SY(wyb+dy*dist)]);
          }
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(pts[0][0],pts[0][1]);
          for(let ri=1;ri<pts.length;ri++)ctx.lineTo(pts[ri][0],pts[ri][1]);
          ctx.closePath();
          ctx.fillStyle='rgba(251,191,36,0.13)';
          ctx.fill();
          ctx.strokeStyle='rgba(251,191,36,'+(0.55+0.35*pulse).toFixed(2)+')';
          ctx.lineWidth=2.0;
          ctx.setLineDash([7,5]);
          ctx.lineDashOffset=-T*36;
          ctx.stroke();
          ctx.setLineDash([]);
          /* 旋转/往复扫描线指示当前扫射射界（被墙体/掩体/关门截断） */
          const swAng=isFull?(T*6.5):(baseAng+Math.sin(T*6.5)*halfArc*0.92);
          const sdx=Math.cos(swAng), sdy=Math.sin(swAng);
          const swD=rayHit(wxb,wyb,sdx,sdy,bRange);
          ctx.strokeStyle='rgba(253,230,138,0.72)';
          ctx.lineWidth=1.8;
          ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(SX(wxb+sdx*swD),SY(wyb+sdy*swD));ctx.stroke();
          ctx.font='700 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillStyle='#FDE68A';
          ctx.fillText((isFull?'全圆扫射 ':'半圆扫射 ')+bRange+'格 · 剩 '+_heroBurst.left+' 发',ax,ay-Math.min(bRange*VIEW.s,42)-26);
          ctx.restore();
        }
        if(G.brawlMode&&!a.alien&&(a._brawlInvulnT||0)>0){
          ctx.strokeStyle='rgba(255,255,255,.92)';
          ctx.lineWidth=2.6;
          ctx.beginPath();ctx.arc(SX(ax),SY(ay),15,0,7);ctx.stroke();
        }
        if(G.brawlMode&&a.alien&&(a._brawlShield|0)>0){
          ctx.strokeStyle='rgba(255,140,100,.9)';
          ctx.lineWidth=2.0;
          ctx.beginPath();ctx.arc(SX(ax),SY(ay),15,0,7);ctx.stroke();
        }
        if(G.brawlMode&&a.alien&&(a._brawlDashT||0)>0){
          ctx.strokeStyle='rgba(240,198,116,.85)';
          ctx.lineWidth=1.6;
          ctx.beginPath();ctx.arc(SX(ax),SY(ay),23,0,7);ctx.stroke();
        }
        if(a===me&&!G.spectMode){
          const _meR=(global.SKGeo&&global.SKGeo.AGENT_R)||0.30;
          ctx.strokeStyle='rgba(240,198,116,.7)';ctx.lineWidth=1.4;
          ctx.beginPath();ctx.ellipse(SX(ax),SY(ay),_meR*VIEW.s,_meR*0.46*VIEW.s,0,0,7);ctx.stroke();
        }
        if(G.brawlMode&&a.alien&&a._knifeCharge&&!a._knifeCharge.fired&&a._knifeCharge.charging!==false){
          const pct=Math.min(1,(a._knifeCharge.t||0)/1.5);
          const bx=SX(ax)-17, by=SY(ay)-46;
          ctx.fillStyle='rgba(10,14,20,.88)';ctx.fillRect(bx,by,34,5);
          ctx.fillStyle='#FF6B61';ctx.fillRect(bx+1,by+1,32*pct,3);
          ctx.strokeStyle='rgba(255,107,97,.75)';ctx.lineWidth=1;ctx.strokeRect(bx,by,34,5);
          const cAng=(a===me)?Math.atan2(G.aimY-a.y,G.aimX-a.x):(a._knifeCharge.ang||0);
          ctx.save();
          ctx.strokeStyle='rgba(255,107,97,'+(0.25+0.45*pct).toFixed(2)+')';
          ctx.lineWidth=1.6;ctx.setLineDash([5,5]);
          ctx.beginPath();ctx.moveTo(SX(ax),SY(ay));
          ctx.lineTo(SX(ax+Math.cos(cAng)*9),SY(ay+Math.sin(cAng)*9));
          ctx.stroke();ctx.restore();
        }
        /* 人物旁冷却条（2026-12-19 用户裁定）：玩家角色的全部可用动作与冷却直接写在角色右侧，
           不用来回看顶部 HUD；冷却中显示倒计时，就绪为绿色，蓄力/等待为红色。 */
        if((G.brawlMode||G.extMode==='escort'||G.extMode==='control'||G.extMode==='demolition')&&a===me&&!G.spectMode&&!G.designMode){
          const BRW=(typeof SKSanity!=='undefined'&&SKSanity.BRAWL)||{};
          const BIO=(typeof SKSanity!=='undefined'&&SKSanity.BIO)||{};
          const sLeft=v=>Math.max(0,Math.ceil(v||0));
          const _isW=!!(global.SKSettings&&global.SKSettings.get&&global.SKSettings.get().controlMode==='wasd');
          const _kUse='E', _kAtk='Q', _kSht=_isW?'左键/空格':'空格';
          const rows=[];
          if(G.extMode==='control'){
            const CTRL=(typeof SKSanity!=='undefined'&&SKSanity.MODES_EXT&&SKSanity.MODES_EXT.control)||{};
            const TH=(typeof SKSanity!=='undefined'&&SKSanity.THROWABLES)||{};
            const hpMax=Math.max(1,Math.round(a._extHpMax||(CTRL.hpMax||100)));
            const hpCur=(typeof SKSanity!=='undefined'&&SKSanity.hpClamp)?SKSanity.hpClamp(a._extHp==null?hpMax:a._extHp,hpMax):Math.max(0,Math.min(hpMax,Math.round(a._extHp||0)));
            const bMax=CTRL.bulletMax!=null?CTRL.bulletMax:4;
            const bRegen=CTRL.bulletRegenSec!=null?CTRL.bulletRegenSec:4;
            const regenPerSec=Math.round((CTRL.regenPerTick||3)/Math.max(0.05,CTRL.regenTickSec||0.25));
            const bCur=a.bullet|0;
            rows.push({k:'生命',v:hpCur+'/'+hpMax,ready:hpCur>hpMax*0.35,cd:hpCur<=hpMax*0.35});
            if(a.downed||!a.alive){
              rows.push({k:'复活',v:a._respawnT!=null?('等待 '+sLeft(a._respawnT)+'s'):'等待复活',ready:false,cd:true});
            }else{
              if(hpCur>=hpMax){
                rows.push({k:'呼吸回血',v:'已满',ready:true,cd:false});
              }else if((a._regenDelay||0)>0){
                rows.push({k:'呼吸回血',v:'脱战 '+sLeft(a._regenDelay)+'s 后回血',ready:false,cd:true});
              }else{
                rows.push({k:'呼吸回血',v:'回血中（+'+regenPerSec+'/s）',ready:true,cd:false});
              }
              rows.push({k:'子弹[1]',v:bCur>0?(bCur+'/'+bMax+(bCur<bMax?('（'+sLeft(a._bRegenT)+'s+1）'):'（已满）')):('恢复中 '+sLeft(a._bRegenT)+'s'),ready:bCur>0,cd:bCur<=0});
              rows.push({k:'弹药回充',v:'每 '+bRegen+'s 1发',ready:true,cd:false});
              const tType=a._throwType||'grenade';
              const tCfg=TH[tType]||TH.grenade||{shortName:'手雷',regenSec:15};
              const nCur=a._ctrlNades!=null?(a._ctrlNades|0):1;
              const nReg=a._nadeRegenT>0?('回复中 '+sLeft(a._nadeRegenT)+'s'):('回复中 '+Math.round(tCfg.regenSec||15)+'s');
              rows.push({k:(tCfg.shortName||'手雷')+'[3/右]',v:a._nadeCharge?'蓄力中…':(nCur>0?(nCur+'/1（按住蓄力）'):nReg),ready:nCur>0,cd:nCur<=0});
              const nearP=(typeof M!=='undefined'&&M.pipes)?M.pipes.some(p=>Math.hypot(p.x-a.x,p.y-a.y)<1.6):false;
              const pcd=a._pipeCD||0;
              rows.push({k:'管道['+_kUse+']',v:!nearP?'需站管道口':(pcd>0?('冷却 '+sLeft(pcd)+'s'):'就绪'),ready:nearP&&pcd<=0,cd:nearP&&pcd>0});
            }
          }else if(G.extMode==='demolition'){
            const st=G.modeState||{};
            const bomb=st.bomb||{};
            const hpMax=Math.max(1,Math.round(a._extHpMax||100));
            const hpCur=Math.max(0,Math.min(hpMax,Math.round(a._extHp==null?hpMax:a._extHp)));
            const isAtk=(a.alien?'red':'blue')===st.atkSide;
            rows.push({k:'生命',v:hpCur+'/'+hpMax,ready:hpCur>hpMax*0.35,cd:hpCur<=hpMax*0.35});
            if(!a.alive||a.downed){
              rows.push({k:'状态',v:'本回合淘汰（等待下局）',ready:false,cd:true});
            }else{
              const mag=a._rifleMag!=null?(a._rifleMag|0):(a.bullet|0);
              const resv=a._rifleReserve!=null?(a._rifleReserve|0):0;
              rows.push({k:'步枪[1]',v:(a._rifleReloadT>0)?('换弹 '+sLeft(a._rifleReloadT)+'s'):(mag+'/'+resv),ready:mag>0,cd:mag<=0});
              rows.push({k:'手枪[2]',v:(a._pistolAmmo!=null?(a._pistolAmmo|0):4)+'/4',ready:true,cd:false});
              if(isAtk){
                const c4Txt=bomb.state==='planted'?('已安放 '+bomb.siteKey+' ('+sLeft(bomb.fuseT)+'s)'):(bomb.carrier===a.i?'你持有 C4（A/B点[E]安放）':(bomb.state==='dropped'?'C4 已掉落（去拾回）':'队友持包'));
                rows.push({k:'C4 炸弹',v:c4Txt,ready:bomb.carrier===a.i||bomb.state==='planted',cd:bomb.state==='dropped'});
              }else{
                const defTxt=bomb.state==='planted'?('A/B点拆包['+_kUse+'] ('+sLeft(bomb.fuseT)+'s)'):'守卫 A(引擎) / B(军械)';
                rows.push({k:'防守目标',v:defTxt,ready:bomb.state!=='planted',cd:bomb.state==='planted'});
              }
            }
          }else if(G.extMode==='escort'){
            const ESC=(typeof SKSanity!=='undefined'&&SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort)||{};
            const hpMax=Math.max(1,Math.round(a._extHpMax||100));
            const hpCur=(typeof SKSanity!=='undefined'&&SKSanity.hpClamp)?SKSanity.hpClamp(a._extHp==null?hpMax:a._extHp,hpMax):Math.max(0,Math.min(hpMax,Math.round(a._extHp||0)));
            const bMax=a.alien?(ESC.ambushBulletMax!=null?ESC.ambushBulletMax:2):(ESC.bulletMax!=null?ESC.bulletMax:2);
            const bRegen=a.alien?(ESC.ambushBulletRegenSec!=null?ESC.ambushBulletRegenSec:5.0):(ESC.bulletRegenSec!=null?ESC.bulletRegenSec:5.0);
            const bCur=a.bullet|0;
            rows.push({k:'生命',v:hpCur+'/'+hpMax,ready:hpCur>hpMax*0.35,cd:hpCur<=hpMax*0.35});
            if(a.downed||!a.alive){
              rows.push({k:'复活',v:a._respawnT!=null?('等待 '+sLeft(a._respawnT)+'s'):'等待复活',ready:false,cd:true});
            }else{
              rows.push({k:'子弹',v:bCur>0?(bCur+'/'+bMax+(bCur<bMax?('（'+sLeft(a._bulletRegenT)+'s+1）'):'（已满）')):('恢复中 '+sLeft(a._bulletRegenT)+'s'),ready:bCur>0,cd:bCur<=0});
              rows.push({k:'弹药回充',v:'每 '+bRegen+'s 1发',ready:true,cd:false});
              if(a.alien){
                const kReady=(a.knife|0)>=1&&(a.knifeCD||0)<=0;
                rows.push({k:'出刀['+_kAtk+']',v:kReady?'就绪':('冷却 '+sLeft(a.knifeCD)+'s'),ready:kReady,cd:!kReady});
                const nearP=(typeof M!=='undefined'&&M.pipes)?M.pipes.some(p=>Math.hypot(p.x-a.x,p.y-a.y)<1.6):false;
                const pcd=a._pipeCD||0;
                rows.push({k:'管道['+_kUse+']',v:!nearP?'需站管道口':(pcd>0?('冷却 '+sLeft(pcd)+'s'):'就绪'),ready:nearP&&pcd<=0,cd:nearP&&pcd>0});
                const sabLeft=a._roomSabLeft|0;
                rows.push({k:'舱室断电',v:sabLeft>0?('剩 '+sabLeft+' 次'):'已用尽',ready:sabLeft>0,cd:false});
              }
            }
          }else if(!a.alien){
            const hpMax=Math.max(1,Math.round(a._brawlHpMax||100));
            const hpCur=Math.max(0,Math.min(hpMax,Math.round(a._brawlHp==null?hpMax:a._brawlHp)));
            const bMax=G.bioMode?((a._brawlUlt||(a._brawlEvo|0)>=(BIO.evoNeed1||3))?(BIO.bulletMaxEvo3||2):(BIO.bulletMaxBase||1)):(BRW.bulletMax||2);
            const medMax=BRW.medMax||2;
            rows.push({k:'生命',v:hpCur+'/'+hpMax,ready:hpCur>hpMax*0.35,cd:hpCur<=hpMax*0.35});
            if(a.downed){
              rows.push({k:'复活',v:(a._brawlRevivesLeft|0)>0?('等待 '+sLeft(a._brawlRespawnT==null?(BRW.humanRespawnSec||4):a._brawlRespawnT)+'s'):'已用尽',ready:false,cd:(a._brawlRevivesLeft|0)>0});
            }else{
              rows.push({k:'子弹',v:(a.bullet|0)>0?((a.bullet|0)+'/'+bMax+((a.bullet|0)<bMax?('（'+sLeft(a._brawlBulletT)+'s+1）'):'（已满）')):('恢复中 '+sLeft(a._brawlBulletT)+'s'),ready:(a.bullet|0)>0,cd:(a.bullet|0)<=0});
              if(!G.bioMode)rows.push({k:'医疗包',v:(a.medkit|0)>0?((a.medkit|0)+'/'+medMax+((a.medkit|0)<medMax?('（'+sLeft(a._brawlMedT)+'s+1）'):'（已满）')):('恢复中 '+sLeft(a._brawlMedT)+'s'),ready:(a.medkit|0)>0,cd:(a.medkit|0)<=0});
            }
            if(G.bioMode&&a._brawlUlt){
              rows.push({k:'横扫['+_kAtk+']',v:(a._brawlUltSlashCD||0)>0?('冷却 '+sLeft(a._brawlUltSlashCD)+'s'):'就绪（3格/伤3/眩晕2s）',ready:(a._brawlUltSlashCD||0)<=0,cd:(a._brawlUltSlashCD||0)>0});
              rows.push({k:'扫射[长按'+_kSht+']',v:(a._brawlBurst&&a._brawlBurst.left>0)?('扫射中 剩'+a._brawlBurst.left+'发'):((a._brawlBurstCD||0)>0?('冷却 '+sLeft(a._brawlBurstCD)+'s'):'就绪（长按0.5s·8发/8格）'),ready:!(a._brawlBurst&&a._brawlBurst.left>0)&&(a._brawlBurstCD||0)<=0,cd:(a._brawlBurstCD||0)>0});
            }
            if((a._brawlInvulnT||0)>0)rows.push({k:'无敌',v:'剩余 '+sLeft(a._brawlInvulnT)+'s',ready:true,cd:false});
            const regenNow=G.bioMode
              ?((a._brawlUlt||(a._brawlEvo|0)>=(BIO.evoNeed3||9))?(BIO.bulletRegenEvo9Sec||3):((a._brawlEvo|0)>=(BIO.evoNeed2||6)?(BIO.bulletRegenEvo6Sec||6):(BIO.bulletRegenBaseSec||10)))
              :(a._brawlEvoDone?((BRW.humanT2BulletRegenSec!=null)?BRW.humanT2BulletRegenSec:1.5):(a._brawlEvoT1?((BRW.humanT1BulletRegenSec!=null)?BRW.humanT1BulletRegenSec:2):(BRW.bulletRegenSec||3)));
            rows.push({k:'弹药回充',v:'每 '+regenNow+'s 1发',ready:true,cd:false});
          }else{
            const hpMax=Math.max(1,Math.round(a._brawlHpMax||100));
            const hpCur=Math.max(0,Math.min(hpMax,Math.round(a._brawlHp==null?hpMax:a._brawlHp)));
            rows.push({k:'生命',v:hpCur+'/'+hpMax,ready:hpCur>hpMax*0.35,cd:hpCur<=hpMax*0.35});
            if((a._brawlDashT||0)>0)rows.push({k:'冲刺['+_kUse+'短]',v:'加速中 '+sLeft(a._brawlDashT)+'s',ready:true,cd:false});
            else if((a._brawlDashCD||0)>0)rows.push({k:'冲刺['+_kUse+'短]',v:'冷却 '+sLeft(a._brawlDashCD)+'s',ready:false,cd:true});
            else {
              const dashCD=G.bioMode
                ?Math.round(((BRW.alienDashCDSec!=null)?BRW.alienDashCDSec:15)*((a._brawlEvo|0)>=(BIO.zombieEvoNeed2||6)?((BIO.zombieEvo6CDMul)||0.8):1))
                :(((a._brawlEvo|0)>=((BRW.alienEvoNeedT2!=null)?BRW.alienEvoNeedT2:6))?((BRW.alienDashEvolvedCDSec!=null)?BRW.alienDashEvolvedCDSec:10):((BRW.alienDashCDSec!=null)?BRW.alienDashCDSec:15));
              rows.push({k:'冲刺['+_kUse+'短]',v:'就绪（冷却'+dashCD+'s）',ready:true,cd:false});
            }
            {
              const nearP=(typeof M!=='undefined'&&M.pipes)?M.pipes.some(p=>Math.hypot(p.x-a.x,p.y-a.y)<1.6):false;
              const pcd=a._pipeCD||0;
              rows.push({k:'地道['+_kUse+'长]',v:!nearP?'需站管道口':(pcd>0?('冷却 '+sLeft(pcd)+'s'):'就绪'),ready:nearP&&pcd<=0,cd:nearP&&pcd>0});
            }
            if((a._brawlSwingCD||0)>0)rows.push({k:'出刀['+_kAtk+']',v:'冷却 '+Math.max(0.1,a._brawlSwingCD).toFixed(1)+'s',ready:false,cd:true});
            else rows.push({k:'出刀['+_kAtk+']',v:'就绪（1.5s）',ready:true,cd:false});
            if(a._knifeCharge&&!a._knifeCharge.fired&&a._knifeCharge.charging!==false){
              const holdNeed=(BRW.knifeThrowHoldSec||1.5);
              rows.push({k:'飞刀[长按'+_kAtk+']',v:'蓄力 '+sLeft(holdNeed-(a._knifeCharge.t||0))+'s',ready:false,cd:true});
            }else if((a._brawlThrowCD||0)>0)rows.push({k:'飞刀[长按'+_kAtk+']',v:'冷却 '+sLeft(a._brawlThrowCD)+'s',ready:false,cd:true});
            else rows.push({k:'飞刀[长按'+_kAtk+']',v:'就绪',ready:true,cd:false});
            if((a._brawlShield|0)>0)rows.push({k:'护盾',v:'×'+(a._brawlShield|0),ready:true,cd:false});
            if(a.downed)rows.push({k:'复活',v:(a._brawlRespawnT!=null?('等待 '+sLeft(a._brawlRespawnT)+'s'):'等待复活'),ready:false,cd:true});
          }
          if(rows.length){
            /* 2026-12-23 用户裁定：状态面板从角色身旁挪到右侧独立信息栏，
               与角色名牌/瞄准线/抛投轨迹/底部槽位栏/小地图/帧率条彻底分开，不再遮挡。
               右侧固定列：贴右边缘、位于小地图下方底部帧率条上方。 */
            const _cwv=(ctx.canvas&&ctx.canvas.clientWidth)||innerWidth;
            const _chv=(ctx.canvas&&ctx.canvas.clientHeight)||innerHeight;
            ctx.save();
            ctx.font='600 10px system-ui';
            ctx.textAlign='left';ctx.textBaseline='middle';
            const padX=8, rowH=15, dotW=8;
            let maxTW=0;
            for(let ri=0;ri<rows.length;ri++) maxTW=Math.max(maxTW,ctx.measureText(rows[ri].k+' '+rows[ri].v).width);
            const panelW=Math.ceil(maxTW)+padX*2+dotW;
            const panelH=rows.length*rowH+8;
            const panelX=Math.max(8,_cwv-panelW-14);
            const panelY=Math.max(264,_chv-46-panelH);
            ctx.fillStyle='rgba(17,21,28,.92)';
            ctx.strokeStyle='rgba(184,139,74,.48)';
            ctx.lineWidth=1.2;
            ctx.beginPath();drawCutRect(ctx,panelX,panelY,panelW,panelH,5);ctx.fill();ctx.stroke();
            for(let ri=0;ri<rows.length;ri++){
              const r=rows[ri], y=panelY+4+ri*rowH+rowH/2;
              ctx.fillStyle=r.cd?'#C9443A':(r.ready?'#8FA86B':'#9AA6B4');
              ctx.beginPath();ctx.arc(panelX+padX+2.5,y,2.4,0,Math.PI*2);ctx.fill();
              ctx.fillStyle=r.cd?'#FFB3AC':(r.ready?'#D4E0B8':'#CBD5E1');
              ctx.fillText(r.k+' '+r.v,panelX+padX+dotW+2,y+0.5);
            }
            ctx.restore();
          }
        }
      }
      if (global.SKPlayerCdRings && G.me && !G.spectMode && !G.designMode) global.SKPlayerCdRings.draw(ctx, G, G.me, SX(ixOf(G.me)), SY(iyOf(G.me)), VIEW.s, T);
      /* 内鬼复活预计位置（2026-12-19 用户裁定）：倒地等待复活的期间，在预定复活点画红圈 + 倒计时 */
      if(G.brawlMode&&!G.spectMode&&G.agents){
        for(const a of G.agents){
          if(!a.alien||(a.alive&&!a.downed)||!a._brawlRespawnPt)continue;
          const rp=a._brawlRespawnPt, rx=SX(rp.x), ry=SY(rp.y);
          const pulse=0.55+0.35*Math.sin(T*6+a.i);
          ctx.save();
          ctx.strokeStyle='rgba(255,70,70,'+pulse.toFixed(2)+')';
          ctx.fillStyle='rgba(255,70,70,.10)';
          ctx.lineWidth=2.2;
          ctx.beginPath();ctx.arc(rx,ry,16,0,7);ctx.fill();ctx.stroke();
          ctx.beginPath();ctx.arc(rx,ry,4,0,7);ctx.stroke();
          ctx.beginPath();ctx.moveTo(rx-22,ry);ctx.lineTo(rx+22,ry);ctx.moveTo(rx,ry-22);ctx.lineTo(rx,ry+22);ctx.stroke();
          ctx.fillStyle='rgba(255,120,110,.95)';ctx.font='600 10px system-ui';ctx.textAlign='center';
          ctx.fillText('内鬼复活 '+Math.max(0,Math.ceil(a._brawlRespawnT||0))+'s',rx,ry-24);
          ctx.restore();
        }
      }
      if(G.brawlMode&&G.brawlSupplies&&G.brawlSupplies.length){
        for(const sc of G.brawlSupplies){
          if(G.brawlFog&&!G.dev&&!G.spectMode&&!visibleAt(sc.x,sc.y))continue;
          const sx=SX(sc.x), sy=SY(sc.y);
          const pulse=0.5+0.4*Math.sin((sc.t||0)*4.5);
          const hi=(sc.evo|0)>=2;   /* 第 60 秒起刷新：每次领取 +2 进化进度，黄色标识（+1 为橄榄铜） */
          const rc=hi?'224,182,110':'143,168,107';
          const hc=hi?'#E0B66E':'#8FA86B';
          ctx.save();
          ctx.strokeStyle='rgba('+rc+','+pulse.toFixed(2)+')';
          ctx.lineWidth=1.8;
          ctx.beginPath();ctx.arc(sx,sy,13,0,7);ctx.stroke();
          ctx.fillStyle=hi?'#332814':'#1C2419';ctx.strokeStyle=hc;ctx.lineWidth=1.6;
          ctx.beginPath();ctx.rect(sx-9,sy-8,18,16);ctx.fill();ctx.stroke();
          ctx.fillStyle=hc;
          ctx.fillRect(sx-1.5,sy-5,3,10);ctx.fillRect(sx-5,sy-1.5,10,3);
          ctx.font='600 9px system-ui';ctx.textAlign='center';ctx.fillStyle=hi?'#FFF3D0':'#D4E0B8';
          ctx.fillText(hi?'物资+2':'物资',sx,sy-13);
          ctx.restore();
        }
      }
      if(G.bullets&&G.bullets.length){
        for(const bl of G.bullets){
          const bx=SX(bl.x), by=SY(bl.y);
          /* 借鉴 Duckov Projectile.TrailRenderer：按真实飞行距离截断尾迹，杜绝出膛倒穿枪身 */
          const maxTailTile=bl.isRifle?3.4:(bl.isBurst?2.6:2.8);
          const trav=bl.traveled!=null?bl.traveled:maxTailTile;
          const tailTile=Math.max(0.35,Math.min(maxTailTile,trav));
          const tx=SX(bl.x-Math.cos(bl.ang)*tailTile), ty=SY(bl.y-Math.sin(bl.ang)*tailTile);
          const inFalloff=!!(bl.halfDmgDist>0&&trav>bl.halfDmgDist);
          const outerCol=bl.isRifle
            ?(inFalloff?'rgba(251,146,60,.26)':'rgba(253,224,71,.34)')
            :(inFalloff?'rgba(249,115,22,.24)':'rgba(251,191,36,.36)');
          const midCol=bl.isRifle
            ?(inFalloff?'rgba(253,186,116,.78)':'rgba(254,240,138,.92)')
            :(inFalloff?'rgba(251,146,60,.82)':'rgba(253,224,71,.94)');
          ctx.save();
          ctx.lineCap='round';
          /* 外层柔光曳光余晖 */
          const gOut=ctx.createLinearGradient(tx,ty,bx,by);
          gOut.addColorStop(0,'rgba(250,204,21,0)');
          gOut.addColorStop(0.65,outerCol);
          gOut.addColorStop(1,midCol);
          ctx.strokeStyle=gOut;
          ctx.lineWidth=bl.isRifle?4.2:4.8;
          ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(bx,by);ctx.stroke();
          /* 核心高速白热曳光束 */
          const gCore=ctx.createLinearGradient(tx,ty,bx,by);
          gCore.addColorStop(0,'rgba(255,255,255,0)');
          gCore.addColorStop(0.55,midCol);
          gCore.addColorStop(1,'rgba(255,255,255,.98)');
          ctx.strokeStyle=gCore;
          ctx.lineWidth=bl.isRifle?1.65:2.0;
          ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(bx,by);ctx.stroke();
          /* 锐利高速弹头亮点 */
          ctx.translate(bx,by);ctx.rotate(bl.ang);
          ctx.fillStyle='#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(5.2,0);
          ctx.lineTo(-2.5,-1.55);
          ctx.lineTo(-3.6,0);
          ctx.lineTo(-2.5,1.55);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      if(G.brawlMode&&G.thrownKnives&&G.thrownKnives.length){
        for(const tk of G.thrownKnives){
          const sx0=SX(tk.sx!=null?tk.sx:tk.x), sy0=SY(tk.sy!=null?tk.sy:tk.y);
          const kx=SX(tk.x), ky=SY(tk.y);
          ctx.save();
          ctx.strokeStyle='rgba(255,90,82,.35)';ctx.lineWidth=5;
          ctx.beginPath();ctx.moveTo(sx0,sy0);ctx.lineTo(kx,ky);ctx.stroke();
          ctx.strokeStyle='rgba(255,215,205,.82)';ctx.lineWidth=1.6;ctx.setLineDash([6,4]);
          ctx.beginPath();ctx.moveTo(sx0,sy0);ctx.lineTo(kx,ky);ctx.stroke();
          ctx.setLineDash([]);
          ctx.translate(kx,ky);ctx.rotate(tk.ang);
          const g=ctx.createLinearGradient(-28,0,10,0);
          g.addColorStop(0,'rgba(255,107,97,0)');g.addColorStop(1,'rgba(255,120,110,.9)');
          ctx.strokeStyle=g;ctx.lineWidth=3.5;
          ctx.beginPath();ctx.moveTo(-28,0);ctx.lineTo(-4,0);ctx.stroke();
          ctx.fillStyle='#FFFFFF';ctx.strokeStyle='#FF5A52';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.moveTo(12,0);ctx.lineTo(-5,-4.5);ctx.lineTo(-2,0);ctx.lineTo(-5,4.5);ctx.closePath();
          ctx.fill();ctx.stroke();
          ctx.restore();
        }
      }
      // 幽灵：半透明 + 青色光晕（活人看不见，幽灵与 DEV 看得见）
      if(!G.designMode)for(const a of G.agents){
        if(a.alive||!a.ghost)continue;
        if(a!==me&&me.alive&&!G.dev)continue;
        const x=SX(ixOf(a)),y=SY(iyOf(a));
        const gs=ghostGlow();
        ctx.drawImage(gs,x-1.5*VIEW.s,y-0.4*VIEW.s-1.5*VIEW.s,3*VIEW.s,3*VIEW.s);
        const im=IMG['cr_'+((a.i%15)+1)];
        const cw=(im&&im.naturalWidth?im.naturalWidth/4:96),ch=(im&&im.naturalHeight?im.naturalHeight/5:160);
        if(ready(im)){
          const w=1.15*VIEW.s,h=w*ch/cw;
          ctx.save();
          ctx.globalAlpha=0.28+0.06*Math.sin(T*2.2+a.i);
          const fr=Math.floor(T*3+a.i)%4;
          ctx.drawImage(im,fr*cw,2*ch,cw,ch,x-w/2,y-h*0.86,w,h);
          ctx.restore();
        }
        if(a.doing>0)drawWork(a,T,true);
        if(!G.dev&&!G.spectMode&&!G.revealAll)drawNameTag(a,Math.round(x),Math.round(y-(ready(im)?(1.15*VIEW.s*ch/cw)*0.86:0)-9),!G.spectMode&&a===me);
        ctx.strokeStyle='rgba(154,166,180,.5)';ctx.lineWidth=1.2;
        ctx.beginPath();ctx.arc(x,y,0.62*VIEW.s,0,7);ctx.stroke();
        if(a===me){
          ctx.strokeStyle='rgba(212,168,98,.8)';ctx.lineWidth=1.6;
          ctx.beginPath();ctx.arc(x,y,1.1*VIEW.s,0,7);ctx.stroke();
        }
      }
      /* 旁观者：第 16 人，只是一台相机幽灵（不参与对局、不进 15 席位） */
      if(G.spectMode&&G.spect){
        const sp=G.spect, x=SX(ixOf(sp)), y=SY(iyOf(sp));
        const rad=ctx.createRadialGradient(x,y-0.4*VIEW.s,0,x,y-0.4*VIEW.s,1.6*VIEW.s);
        rad.addColorStop(0,'rgba(212,168,98,.22)');rad.addColorStop(1,'rgba(212,168,98,0)');
        ctx.fillStyle=rad;ctx.beginPath();ctx.arc(x,y-0.4*VIEW.s,1.6*VIEW.s,0,7);ctx.fill();
        ctx.save();
        ctx.strokeStyle='rgba(212,168,98,.85)';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.arc(x,y,0.5*VIEW.s,0,7);ctx.stroke();
        ctx.beginPath();ctx.arc(x,y-0.62*VIEW.s,0.26*VIEW.s,0,7);ctx.stroke();
        ctx.restore();
        const txt='旁观者';
        ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const w=Math.ceil(ctx.measureText(txt).width+14);
        const sx=Math.round(x), sy=Math.round(y-1.55*VIEW.s);
        ctx.fillStyle='rgba(17,21,28,.90)';
        ctx.beginPath();drawCutRect(ctx,Math.round(sx-w/2),sy-9,w,18,3);ctx.fill();
        ctx.strokeStyle='rgba(212,168,98,.65)';ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle='#E0B66E';ctx.fillText(txt,sx,sy);
      }
      /* 设计者位置标记：人物模型不绘制，全图镜头下需要一个"我在哪"的参照。
         这是光标不是角色 —— 固定像素大小，缩到整船也看得见（不随 VIEW.s 缩小）。 */
      if(G.designMode){
        const x=SX(ixOf(me)),y=SY(iyOf(me));
        ctx.save();
        ctx.strokeStyle='rgba(212,168,98,.9)';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.arc(x,y,9,0,7);ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x-14,y);ctx.lineTo(x-5,y);ctx.moveTo(x+5,y);ctx.lineTo(x+14,y);
        ctx.moveTo(x,y-14);ctx.lineTo(x,y-5);ctx.moveTo(x,y+5);ctx.lineTo(x,y+14);
        ctx.stroke();
        ctx.fillStyle='rgba(224,182,110,.95)';
        ctx.beginPath();ctx.arc(x,y,2,0,7);ctx.fill();
        ctx.restore();
      }
      // 动作特效层（角色之上、雾之下）
      drawFx(d,T);
      // 拖拽绳：玩家与 AI 都能被看到；颜色不区分阵营，避免泄露异形身份
      for(const a of G.agents){
        if(a.drag==null)continue;
        if(a!==me&&!canSee(a))continue;
        const b=G.agents[a.drag],bp=b?bodyPos(b):null; if(!bp)continue;
        ctx.save();ctx.setLineDash([4,4]);
        ctx.strokeStyle=a===me?'rgba(240,198,116,.55)':'rgba(224,140,100,.42)';
        ctx.lineWidth=1.4;
        ctx.beginPath();ctx.moveTo(SX(a.x),SY(a.y));ctx.lineTo(SX(bp[0]),SY(bp[1]));ctx.stroke();ctx.restore();
      }
      // 扩展模式世界层叠加（迷雾之下：热点圈、撤离区、护送路径、物资箱、掩体裁剪烟雾/火圈等）
      if (G.extMode && global.SKModes) {
        const _mImpl = global.SKModes.get(G.extMode);
        if (_mImpl && _mImpl.drawOverlay) {
          try { _mImpl.drawOverlay({ G, M, ctx, SX, SY, VIEW, canSee, visibleAt, roomNameById, free: (typeof free==='function'?free:R.free), doorBlockedSegment: (typeof doorBlockedSegment==='function'?doorBlockedSegment:R.doorBlockedSegment), coverBlocksRay: _coverBlocksRay, clipZoneByCover: clipZoneByCover }, 'world', T); } catch (_) {}
        }
      }
      drawFog();
      /* R3 扣血数字飘字层（在迷雾之上渲染、按可见性过滤，保证数字清晰不被黑幕压暗） */
      if(G.dmgPopups&&G.dmgPopups.length){
        ctx.save();
        ctx.textAlign='center';ctx.textBaseline='middle';
        for(let pi=G.dmgPopups.length-1;pi>=0;pi--){
          const pop=G.dmgPopups[pi];
          pop.t-=d;
          if(pop.t<=0){G.dmgPopups.splice(pi,1);continue;}
          pop.x+=(pop.vx||0)*d*0.42;
          pop.y+=(pop.vy||-1.6)*d*0.48;
          pop.vy=(pop.vy||-1.6)+2.2*d;
          if(!pop.isMe&&!visibleAt(pop.x,pop.y))continue;
          const dur=pop.dur||0.78;
          const age=dur-pop.t;
          const popIn=age<0.12?(1.35-0.35*(age/0.12)):1.0;
          const al=pop.t<0.25?Math.max(0,pop.t/0.25):1.0;
          const sc=(pop.scale||1)*popIn;
          const px=SX(pop.x), py=SY(pop.y);
          ctx.save();
          ctx.globalAlpha=al;
          ctx.translate(px,py);
          ctx.scale(sc,sc);
          ctx.font=(pop.crit?'800 14px':'700 12.5px')+' system-ui';
          ctx.lineWidth=3.6;ctx.lineJoin='round';
          ctx.strokeStyle='rgba(7,9,12,0.92)';
          ctx.strokeText(pop.text,0,0);
          ctx.fillStyle=pop.color||'#FF7B72';
          ctx.fillText(pop.text,0,0);
          ctx.restore();
        }
        ctx.restore();
      }
      // 扩展模式迷雾之上叠加（警报、指引箭头、失压边框等）
      if (G.extMode && global.SKModes) {
        const _mImpl2 = global.SKModes.get(G.extMode);
        if (_mImpl2 && _mImpl2.drawOverlay) {
          try { _mImpl2.drawOverlay({ G, M, ctx, SX, SY, VIEW, canSee, visibleAt, roomNameById }, 'hud', T); } catch (_) {}
        }
      }
      if(_shaked)ctx.restore();
      /* 持有枪械且未切到投掷物槽位时：绘制动态开合准星 + 三色有效射程距离标尺 + ADS 开镜聚焦圈 + 命中/爆头/击杀叉标 */
      if(G._hitMarkerT>0){
        G._hitMarkerT=Math.max(0,G._hitMarkerT-d);
        if(G._hitMarkerT<=0)G._hitMarkerHead=false;
      }
      if(G._killMarkerT>0)G._killMarkerT=Math.max(0,G._killMarkerT-d);
      const _adsBlend=Math.max(0,Math.min(1,G._adsBlend||0));
      if(!G.spectMode&&!G.designMode&&me.alive&&!me.downed&&!me.detained&&(me.stunT||0)<=0&&(me.bullet|0)>0&&!(me._activeSlot>=3&&me._activeSlot<=5)&&!me._nadeCharge){
        const isRifleEcon=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G));
        const bProf=isRifleEcon?SKWeaponEcon.getBallisticProfile(G,me):null;
        const halfDist=bProf?bProf.halfDmgDist:(SKSanity.SHOT.range||8);
        const maxDist=bProf?bProf.maxDist:(SKSanity.SHOT.range||8);
        const rad=Math.min(SKSanity.SHOT.range||8,halfDist);
        const a0=shotAimAng(me);
        const mwx=ixOf(me), mwy=iyOf(me);
        ctx.save();
        /* 随鼠标方向绘制真实预期射击中线（撞墙/门处截断；已移除旧版黄色扇形范围） */
        const aimWorldDist=(G.aimX!=null&&G.aimY!=null)?Math.hypot(G.aimX-me.x,G.aimY-me.y):rad;
        const traceLim=Math.min(maxDist,Math.max(0.5,aimWorldDist));
        let midT=traceLim, midBlocked=false;
        for(let st=0.14;st<=traceLim;st+=0.14){
          const px=me.x+Math.cos(a0)*st, py=me.y+Math.sin(a0)*st;
          if(!losNow(me.x,me.y,px,py)){midT=Math.max(0.15,st-0.07);midBlocked=true;break;}
        }
        const ex=mwx+Math.cos(a0)*midT, ey=mwy+Math.sin(a0)*midT;
        /* Duckov 三色射程色：绿=满伤有效射程 / 黄=衰减带 / 红=超距或遮挡 */
        const overMax=!midBlocked&&aimWorldDist>maxDist;
        const inHalf=!midBlocked&&!overMax&&aimWorldDist>halfDist;
        const rangeCol=(midBlocked||overMax)?'#F87171':(inHalf?'#FACC15':'#4ADE80');
        ctx.setLineDash(_adsBlend>0.25?[]:[6,5]);
        ctx.beginPath();ctx.moveTo(SX(mwx),SY(mwy));ctx.lineTo(SX(ex),SY(ey));
        ctx.strokeStyle=midBlocked?'rgba(248,113,113,.55)':(inHalf?'rgba(250,204,21,.55)':(_adsBlend>0.25?'rgba(74,222,128,.62)':'rgba(74,222,128,.38)'));
        ctx.lineWidth=_adsBlend>0.25?1.6:1.25;
        ctx.stroke();
        ctx.setLineDash([]);
        /* 动态四向开合准星（随当前实时散布张合 + ADS 开镜大幅收紧 + 射击瞬时 punch） */
        const aimSx=(G.aimX!=null&&G.aimY!=null)?SX(G.aimX):SX(ex);
        const aimSy=(G.aimX!=null&&G.aimY!=null)?SY(G.aimY):SY(ey);
        const curScat=isRifleEcon?SKWeaponEcon.getCurrentScatter(G,me):(me._ads?0.006:0.028);
        const punch=(me._scatterPunch||0)*5.5;
        const minGap=_adsBlend>0.2?3.0:5.0;
        const gap=Math.max(minGap,Math.min(28,Math.tan(curScat)*Math.max(2.2,Math.min(12,aimWorldDist))*VIEW.s*0.65+(4.5-1.8*_adsBlend)+punch));
        const arm=6.5+_adsBlend*1.5;
        /* ADS 开镜聚焦圆环与四周暗角反馈 */
        if(_adsBlend>0.03){
          const scopeR=gap+arm+4.5;
          ctx.save();
          ctx.globalAlpha=0.58*_adsBlend;
          ctx.strokeStyle=rangeCol;
          ctx.lineWidth=1.25;
          ctx.beginPath();ctx.arc(aimSx,aimSy,scopeR,0,Math.PI*2);ctx.stroke();
          /* 四角精细瞄具刻度 */
          ctx.globalAlpha=0.85*_adsBlend;
          ctx.beginPath();
          for(let qi=0;qi<4;qi++){
            const qa=Math.PI/4+qi*Math.PI/2;
            ctx.moveTo(aimSx+Math.cos(qa)*(scopeR-2.5),aimSy+Math.sin(qa)*(scopeR-2.5));
            ctx.lineTo(aimSx+Math.cos(qa)*(scopeR+2.5),aimSy+Math.sin(qa)*(scopeR+2.5));
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle='rgba(7,10,16,.85)';
        ctx.lineWidth=3.0;
        ctx.beginPath();
        ctx.moveTo(aimSx-gap-arm,aimSy);ctx.lineTo(aimSx-gap,aimSy);
        ctx.moveTo(aimSx+gap,aimSy);ctx.lineTo(aimSx+gap+arm,aimSy);
        ctx.moveTo(aimSx,aimSy-gap-arm);ctx.lineTo(aimSx,aimSy-gap);
        ctx.moveTo(aimSx,aimSy+gap);ctx.lineTo(aimSx,aimSy+gap+arm);
        ctx.stroke();
        ctx.strokeStyle=rangeCol;
        ctx.lineWidth=1.5;
        ctx.beginPath();
        ctx.moveTo(aimSx-gap-arm,aimSy);ctx.lineTo(aimSx-gap,aimSy);
        ctx.moveTo(aimSx+gap,aimSy);ctx.lineTo(aimSx+gap+arm,aimSy);
        ctx.moveTo(aimSx,aimSy-gap-arm);ctx.lineTo(aimSx,aimSy-gap);
        ctx.moveTo(aimSx,aimSy+gap);ctx.lineTo(aimSx,aimSy+gap+arm);
        ctx.stroke();
        /* 中心微点 + 墙体阻挡落点提示 */
        ctx.fillStyle=_adsBlend>0.25?'#FFFFFF':rangeCol;
        ctx.beginPath();ctx.arc(aimSx,aimSy,_adsBlend>0.25?2.0:1.8,0,Math.PI*2);ctx.fill();
        if(midBlocked){
          const exs=SX(ex), eys=SY(ey);
          ctx.fillStyle='#F87171';
          ctx.beginPath();ctx.arc(exs,eys,3.0,0,Math.PI*2);ctx.fill();
        }
        /* 命中 / 爆头 / 击杀叉标（Hitmarker / Headshot / Killmarker） */
        if((G._killMarkerT||0)>0||(G._hitMarkerT||0)>0){
          const isKill=(G._killMarkerT||0)>0;
          const isHead=!!G._hitMarkerHead;
          const mAlpha=isKill?Math.min(1,G._killMarkerT/0.25):Math.min(1,G._hitMarkerT/0.14);
          const mIn=isKill?4.5:(isHead?4.0:3.5);
          const mOut=isKill?12.0:(isHead?11.0:8.5);
          ctx.save();
          ctx.globalAlpha=mAlpha;
          ctx.strokeStyle=isHead?'#FACC15':(isKill?'#EF4444':(G._hitMarkerFalloff?'#FACC15':'#FFFFFF'));
          ctx.lineWidth=(isKill||isHead)?2.6:1.8;
          ctx.beginPath();
          ctx.moveTo(aimSx-mOut,aimSy-mOut);ctx.lineTo(aimSx-mIn,aimSy-mIn);
          ctx.moveTo(aimSx+mOut,aimSy-mOut);ctx.lineTo(aimSx+mIn,aimSy-mIn);
          ctx.moveTo(aimSx-mOut,aimSy+mOut);ctx.lineTo(aimSx-mIn,aimSy+mIn);
          ctx.moveTo(aimSx+mOut,aimSy+mOut);ctx.lineTo(aimSx+mIn,aimSy+mIn);
          ctx.stroke();
          if(isHead){
            ctx.strokeStyle='#EF4444';
            ctx.lineWidth=1.5;
            ctx.beginPath();
            ctx.moveTo(aimSx,aimSy-mIn-2);ctx.lineTo(aimSx+mIn+2,aimSy);
            ctx.lineTo(aimSx,aimSy+mIn+2);ctx.lineTo(aimSx-mIn-2,aimSy);
            ctx.closePath();ctx.stroke();
          }
          ctx.restore();
        }
        /* Duckov 准星右下角实时距离数字（绿=满伤 / 黄=衰减 / 红=超距或阻挡） */
        if(isRifleEcon){
          const distLabel=(midBlocked?'✕ ':'')+aimWorldDist.toFixed(1)+'m'+(_adsBlend>0.35?' · ADS':'');
          ctx.font='600 10.5px ui-monospace,Consolas,monospace';
          ctx.textAlign='left';ctx.textBaseline='top';
          ctx.lineWidth=2.6;ctx.strokeStyle='rgba(6,9,14,.92)';
          ctx.strokeText(distLabel,aimSx+gap+5,aimSy+gap+2);
          ctx.fillStyle=rangeCol;
          ctx.fillText(distLabel,aimSx+gap+5,aimSy+gap+2);
        }
        ctx.restore();
        /* 极轻度开镜边缘聚焦暗角（不遮挡视野，仅强化开镜进入感） */
        if(_adsBlend>0.03){
          ctx.save();
          const ag=ctx.createRadialGradient(innerWidth/2,innerHeight/2,Math.min(innerWidth,innerHeight)*0.36,
            innerWidth/2,innerHeight/2,Math.max(innerWidth,innerHeight)*0.74);
          ag.addColorStop(0,'rgba(4,8,14,0)');
          ag.addColorStop(1,'rgba(4,8,14,'+(0.22*_adsBlend).toFixed(3)+')');
          ctx.fillStyle=ag;ctx.fillRect(0,0,innerWidth,innerHeight);
          ctx.restore();
        }
      }
      /* 本人任务点画在雾之上：夜里/隔墙也能看到目标舱室与设备位置 */
      drawTaskMarkers(T,G.spectMode?[]:myLeft);
      /* 声纹画在雾之上：墙后的脚步/刀声也能看见方向 */
      drawWaves(d);
      // 受击红晕（命中反馈）
      if(me.act&&me.act.kind==='hurt'){
        const hk=1-Math.max(0,me.act.t)/me.act.dur;
        const rg=ctx.createRadialGradient(innerWidth/2,innerHeight/2,Math.min(innerWidth,innerHeight)*0.22,
          innerWidth/2,innerHeight/2,Math.max(innerWidth,innerHeight)*0.72);
        rg.addColorStop(0,'rgba(180,20,20,0)');
        rg.addColorStop(1,'rgba(180,20,20,'+(0.5*hk).toFixed(2)+')');
        ctx.fillStyle=rg;ctx.fillRect(0,0,innerWidth,innerHeight);
      }
      /* R3 玩家受击方向战术指示弧（屏幕中央红铜色 chevron 指向来袭方向） */
      if(G._hitDirAlert&&G._hitDirAlert.t>0){
        G._hitDirAlert.t-=d;
        const ha=Math.max(0,Math.min(1,G._hitDirAlert.t/Math.max(0.05,G._hitDirAlert.dur||0.55)));
        if(ha>0.01){
          const cx=innerWidth/2, cy=innerHeight/2;
          const rad=Math.max(64,Math.min(innerWidth,innerHeight)*0.16);
          const ang=G._hitDirAlert.ang||0;
          ctx.save();
          ctx.globalAlpha=ha*0.92;
          ctx.translate(cx,cy);
          ctx.rotate(ang);
          ctx.strokeStyle='#C9443A';
          ctx.lineWidth=4.5;
          ctx.lineCap='butt';
          ctx.beginPath();
          ctx.arc(0,0,rad,-0.46,0.46);
          ctx.stroke();
          ctx.strokeStyle='#E0B66E';
          ctx.lineWidth=1.6;
          ctx.beginPath();
          ctx.arc(0,0,rad+4,-0.34,0.34);
          ctx.stroke();
          ctx.fillStyle='#C9443A';
          ctx.strokeStyle='#07090C';
          ctx.lineWidth=1.4;
          ctx.beginPath();
          ctx.moveTo(rad+12,0);
          ctx.lineTo(rad+2,-7);
          ctx.lineTo(rad+5,0);
          ctx.lineTo(rad+2,7);
          ctx.closePath();
          ctx.fill();ctx.stroke();
          ctx.restore();
        }
        if(G._hitDirAlert.t<=0)G._hitDirAlert=null;
      }
      /* 身份标签：DEV / 旁观是全知；**终结者时刻只公开"异形 / 人类"这一层**。
         尸体上的"凶手 X"属于额外的全知信息，仍然只在 DEV / 旁观出现（2026-11-03）。 */
      if(G.dev||G.spectMode||G.revealAll){
        const omniscient=!!(G.dev||G.spectMode);
        for(const a of G.agents){
          const isHero=!!(G.bioMode&&a._brawlUlt&&a.alive&&!a.downed);
          if(!omniscient&&G.brawlMode&&G.brawlFog&&a!==G.me&&!isHero&&!visibleAt(a.x,a.y))continue;
          const axL=(a.alive&&!a.downed)?ixOf(a):a.x;
          const ayL=(a.alive&&!a.downed)?iyOf(a):a.y;
          const y=SY(ayL)-(a.alive&&!a.downed?1.55:0.9)*VIEW.s;
          const _roleLabel=(G.extMode==='control'||G.extMode==='demolition')?(a.alien?'红队':'蓝队')
            :(G.extMode==='escort'?(a._isVip?'博士':(a.alien?'伏击':'护卫'))
              :(G.extMode==='boss'?'小队':(isHero?'人类英雄':(a.alien?'内鬼':'人类'))));
          let txt=tagName(a)+' · '+_roleLabel;
          if(!a.alive)txt+=' · 幽灵';
          else if(a.downed)txt+=' · 濒死';
          else if(a.detained)txt+=' · 被擒';
          const fg=isHero?'#E0B66E':(a.alien?'#FF7B72':((!G.spectMode&&a===G.me)?'#E0B66E':'#9AA6B4'));
          const sp=labelSprite(txt,fg,'rgba(8,11,16,.82)');
          ctx.drawImage(sp.c,Math.round(SX(axL)-sp.w/2),Math.round(y-sp.h/2),sp.w,sp.h);
          const bp=bodyPos(a);
          if(omniscient&&bp&&!a.alive){
            const by=SY(bp[1])+0.95*VIEW.s;
            const kt='尸体 · 凶手 '+(a.killedBy!=null?G.agents[a.killedBy].name:'?');
            const kp=labelSprite(kt,'#FF9A90','rgba(40,8,8,.85)');
            ctx.drawImage(kp.c,Math.round(SX(bp[0])-kp.w/2),Math.round(by-kp.h/2),kp.w,kp.h);
          }
        }
      }
      /* 全图模式本身已展示完整船体，再叠小地图会盖住右上角的监控室 */
      if(G.camMode!=='map') drawMini();
      /* 全模式通用命中/击杀反馈：屏幕中央 X 命中标记 + 顶部播报胶囊 */
      if(G.hitMarkT>0){
        G.hitMarkT=Math.max(0,G.hitMarkT-d);
        const hmMax=G.hitMarkMax||0.22;
        const hmA=Math.min(1,G.hitMarkT/Math.max(0.05,hmMax));
        const cx=innerWidth/2, cy=innerHeight/2;
        const isK=!!G.hitMarkKill;
        const rIn=isK?7:5, rOut=isK?(18+(1-hmA)*7):13;
        ctx.save();
        ctx.globalAlpha=hmA;
        ctx.strokeStyle=isK?'#FF5A52':'#FFF3C4';
        ctx.lineWidth=isK?2.8:2.0;
        ctx.lineCap='round';
        ctx.beginPath();
        ctx.moveTo(cx-rOut,cy-rOut);ctx.lineTo(cx-rIn,cy-rIn);
        ctx.moveTo(cx+rOut,cy-rOut);ctx.lineTo(cx+rIn,cy-rIn);
        ctx.moveTo(cx-rOut,cy+rOut);ctx.lineTo(cx-rIn,cy+rIn);
        ctx.moveTo(cx+rOut,cy+rOut);ctx.lineTo(cx+rIn,cy+rIn);
        ctx.stroke();
        ctx.restore();
      }
      if(G.killFeed&&G.killFeed.length){
        const fCx=innerWidth/2;
        /* 热点模式顶部中央是比分/热点面板（y 12..98 或 98..184），命中/击杀反馈下移避免压住它 */
        let fy=(G.extMode==='control'||G.extMode==='demolition')?((G.dev||G.spectMode)?202:116):72;
        ctx.save();
        ctx.font='700 12.5px system-ui';
        ctx.textAlign='center';
        ctx.textBaseline='middle';
        for(let fi=G.killFeed.length-1;fi>=0;fi--){
          const it=G.killFeed[fi];
          it.t-=d;
          if(it.t<=0){G.killFeed.splice(fi,1);continue;}
        }
        for(let fi=0;fi<G.killFeed.length;fi++){
          const it=G.killFeed[fi];
          const al=Math.min(1,it.t/0.45);
          const tw=ctx.measureText(it.text).width+26;
          ctx.globalAlpha=al;
          ctx.fillStyle=it.kind==='kill'?'rgba(48,12,14,.88)':'rgba(14,18,26,.84)';
          ctx.strokeStyle=it.kind==='kill'?'rgba(255,107,97,.85)':'rgba(240,198,116,.65)';
          ctx.lineWidth=1.2;
          ctx.fillRect(fCx-tw/2,fy-11,tw,22);
          ctx.strokeRect(fCx-tw/2,fy-11,tw,22);
          ctx.fillStyle=it.col||'#FFF3D0';
          ctx.fillText(it.text,fCx,fy+0.5);
          fy+=26;
        }
        ctx.restore();
      }
      /* 左上角实时竞技击杀播报（仅非推理模式：人鬼 / 生化 / 全部扩展对抗模式） */
      if(G.arenaFeed&&G.arenaFeed.length&&(G.brawlMode||G.bioMode||G.extMode)){
        if(!global._skFeedIcons){
          global._skFeedIcons={
            rifle:Object.assign(new Image(),{src:'assets/ui/rifle-icon.webp'}),
            gun:Object.assign(new Image(),{src:'assets/icon-gun.webp'}),
            knife:Object.assign(new Image(),{src:'assets/icon-knife.webp'}),
            grenade:Object.assign(new Image(),{src:'assets/grenade-sprite.webp'}),
            molotov:Object.assign(new Image(),{src:'assets/molotov-sprite.webp'})
          };
        }
        const _fi=global._skFeedIcons;
        if(!_fi.rifle)_fi.rifle=Object.assign(new Image(),{src:'assets/ui/rifle-icon.webp'});
        if(!_fi.molotov)_fi.molotov=Object.assign(new Image(),{src:'assets/molotov-sprite.webp'});
        // 动态避让左上角 HUD / 蓝队框框底部，留 14px 呼吸间距
        let fy0=152;
        try{
          const _hudEl=document.getElementById('hud')||document.querySelector('.hud')||document.querySelector('#top-left');
          if(_hudEl){
            const _hr=_hudEl.getBoundingClientRect();
            if(_hr&&_hr.bottom>40&&_hr.bottom<innerHeight*0.45)fy0=Math.max(118,Math.ceil(_hr.bottom)+14);
          }
        }catch(_){}
        const fx0=16, rowH=26, gap=6;
        ctx.save();
        ctx.font='700 12px system-ui';
        ctx.textBaseline='middle';
        for(let ai=G.arenaFeed.length-1;ai>=0;ai--){
          const it=G.arenaFeed[ai];
          it.t-=d;
          it.age=(it.age||0)+d;
          if(it.t<=0){G.arenaFeed.splice(ai,1);continue;}
        }
        for(let ai=0;ai<G.arenaFeed.length;ai++){
          const it=G.arenaFeed[ai];
          // 入场弹性滑入（0..0.22s）+ 退场渐隐左滑（最后 0.55s）
          const inP=Math.min(1,(it.age||0)/0.22);
          const easeIn=1-Math.pow(1-inP,3);
          const outP=it.t<0.55?Math.max(0,it.t/0.55):1;
          const slideX=(1-easeIn)*-38-(1-outP)*18;
          const al=Math.min(1,inP*1.6)*outP;

          const icKey=it.weapon==='molotov'?'molotov'
            :(it.weapon==='grenade'?'grenade'
              :(it.weapon==='rifle'?'rifle'
                :((it.weapon==='knife'||it.weapon==='throw')?'knife':'gun')));
          const icImg=_fi[icKey];
          const icOk=!!(icImg&&icImg.complete&&icImg.naturalWidth>0);
          const iW=icOk?(icKey==='rifle'?34:20):14;
          const kW=ctx.measureText(it.kName).width;
          const vW=ctx.measureText(it.vName).width;
          const hsTxt=it.headshot?'[爆头]':'';
          const hsW=hsTxt?Math.ceil(ctx.measureText(hsTxt).width)+6:0;
          /* 击杀得分只在「自己完成击杀」的播报里显示：AI 互杀/自己被杀的金色 +N 分会被误读成自己的得分 */
          const ptsTxt=(it.killerIsMe&&it.pts>0)?('+'+it.pts+' 分'):'';
          const ptsW=ptsTxt?Math.ceil(ctx.measureText(ptsTxt).width)+10:0;
          const padL=11, padR=11, sp=8;
          const bw=padL+kW+sp+iW+hsW+sp+vW+padR+ptsW;
          const bx=fx0+slideX;
          const by=fy0+ai*(rowH+gap);

          ctx.globalAlpha=al;
          ctx.fillStyle=it.isMe?'rgba(30,24,14,.92)':'rgba(17,21,28,.90)';
          ctx.strokeStyle=it.isMe?'rgba(212,168,98,.92)':'rgba(154,166,180,.36)';
          ctx.lineWidth=it.isMe?1.6:1.0;
          ctx.beginPath();
          drawCutRect(ctx,bx,by,bw,rowH,4);
          ctx.fill();
          ctx.stroke();

          // 左侧阵营色竖条
          ctx.fillStyle=it.kCol||'#5AA9FF';
          ctx.fillRect(bx,by+4,3,rowH-8);

          const cy=by+rowH/2+0.5;
          let cx=bx+padL;
          ctx.textAlign='left';
          ctx.fillStyle=it.kCol||'#5AA9FF';
          ctx.fillText(it.kName,cx,cy);
          cx+=kW+sp;
          if(icOk){
            if(icKey==='rifle'){
              const rw=34, rh=14;
              ctx.save();
              ctx.translate(cx+iW/2, cy);
              ctx.scale(-1, 1); /* rifle-icon.webp 原图朝左，翻转朝右对齐击杀方向 */
              ctx.drawImage(icImg, -rw/2, -rh/2, rw, rh);
              ctx.restore();
            }else{
              const s=icKey==='gun'?21:19;
              ctx.drawImage(icImg,cx+(iW-s)/2,cy-s/2,s,s);
            }
          }else{
            const wFallback=icKey==='molotov'?'火':(icKey==='grenade'?'雷':(icKey==='rifle'?'步枪':(icKey==='knife'?'刀':'手枪')));
            ctx.fillStyle=icKey==='molotov'?'#FB923C':(icKey==='grenade'?'#FACC15':(icKey==='rifle'?'#93C5FD':(icKey==='knife'?'#FB923C':'#CBD5E1')));
            ctx.fillText(wFallback,cx,cy);
          }
          cx+=iW+sp;
          if(hsTxt){
            ctx.fillStyle='#FACC15';
            ctx.fillText(hsTxt,cx-2,cy);
            cx+=hsW;
          }
          ctx.fillStyle=it.vCol||'#FF6B61';
          ctx.fillText(it.vName,cx,cy);
          if(ptsTxt){
            ctx.textAlign='right';
            ctx.fillStyle='#FDE68A';
            ctx.fillText(ptsTxt,bx+bw-padR,cy);
            ctx.textAlign='left';
          }
        }
        ctx.restore();
      }
      if(G.msgT>0){G.msgT-=d;
        const _mToast=document.documentElement.dataset.mobile==='1';
        if(!(_mToast&&document.documentElement.dataset.mapOpen==='1')){
          ctx.fillStyle='rgba(240,198,116,.95)';
          ctx.font=_mToast?'500 11.5px system-ui':'500 14px system-ui';
          ctx.textAlign='center';
          if(_mToast) ctx.fillText(G.msg,innerWidth/2,52,Math.max(220,innerWidth-360));
          else if(G.extMode==='control'||G.extMode==='demolition') ctx.fillText(G.msg,innerWidth/2,Math.max(120,innerHeight-114)); /* 让出底部 1–5 槽位栏 */
          else ctx.fillText(G.msg,innerWidth/2,innerHeight-92);
        }}
      /* 所有模式通用开局准备期倒计时（热点模式有自己的面板提示行，prepT=0 不重复绘制） */
      if(G.prepT>0){
        const _pt=Math.max(0,G.prepT);
        const _pcy=Math.min(innerHeight-140,Math.max(220,innerHeight*0.42));
        const _ptxt='准备阶段 '+_pt.toFixed(1)+'s · 原地待命';
        ctx.save();
        ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.font='700 15px system-ui';
        const _pw=Math.max(150,Math.ceil(ctx.measureText(_ptxt).width)+34);
        ctx.fillStyle='rgba(14,18,23,.90)';
        ctx.strokeStyle='rgba(212,168,98,.70)'; ctx.lineWidth=1.2;
        ctx.beginPath();
        drawCutRect(ctx,innerWidth/2-_pw/2,_pcy-17,_pw,34,6);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle='#F0C674';
        ctx.fillText(_ptxt,innerWidth/2,_pcy+0.5);
        ctx.restore();
      }
      /* 大横幅：淡入 0.35s / 尾段 0.7s 淡出，中间实心可读 */
      if(G.banner&&G.banner.t>0){
        G.banner.t-=d;
        const b=G.banner;
        const fin=Math.min(1,(b.dur-b.t)/0.35);
        const fout=Math.min(1,Math.max(0,b.t)/0.7);
        const alpha=Math.max(0,Math.min(fin,fout));
        if(alpha>0.01){
          const cx=innerWidth/2, cy=innerHeight*0.30;
          ctx.save();
          ctx.globalAlpha=alpha;
          ctx.textAlign='center';ctx.textBaseline='middle';
          const w=Math.min(innerWidth-80,560), h=86;
          ctx.fillStyle='rgba(14,18,23,.92)';
          ctx.strokeStyle='rgba(212,168,98,.65)';ctx.lineWidth=1.2;
          ctx.beginPath();drawCutRect(ctx,cx-w/2,cy-h/2,w,h,8);ctx.fill();ctx.stroke();
          ctx.fillStyle='#F0C674';ctx.font='600 13px system-ui';
          ctx.fillText(G.extMode==='control'?'热点争夺':(G.extMode==='demolition'?'爆破模式':(G.tutorialMode?'新手训练':'TERMINATOR')),cx,cy-h/2+24);
          ctx.fillStyle='#FFF3D0';ctx.font=(b.text&&b.text.length>14?'600 19px system-ui':'600 26px system-ui');
          ctx.fillText(b.text,cx,cy+8);
          ctx.restore();
        }
        if(b.t<=0)G.banner=null;
      }
      /* 按住 Tab 实时战绩面板（全模式通用：顶部我的战绩卡片 + 下方全局实时排行） */
      if(G.tabBoard&&G.agents&&G.agents.length){
        const W=innerWidth, H=innerHeight;
        const rows=[];
        for(let i=0;i<G.agents.length;i++){
          const ag=G.agents[i];
          if(!ag||ag._ctrlBench)continue;
          const st=ag._stat||{score:0,k:0,d:0,a:0,dmg:0,infect:0,revive:0,crate:0,task:0,search:0,voteOk:0};
          const isMe=(!G.spectMode&&ag===G.me);
          let camp=G.bioMode
            ?(ag._bioMother?'母体':(ag._bioWasHero?'英雄':(ag.alien?'僵尸':'人类')))
            :((G.extMode==='control'||G.extMode==='demolition')?(ag.alien?'红队':'蓝队')
              :(G.extMode==='escort'?(ag._isVip?'博士':(ag.alien?'伏击':'护卫'))
                :(G.extMode==='boss'?(ag._isBoss?'头目':'小队')
                  :(ag.alien?'内鬼':'人类'))));
          let campCol=G.bioMode
            ?(ag._bioMother?'#FF5E57':(ag._bioWasHero?'#F0C674':(ag.alien?'#FF8A7A':'#9AA6B4')))
            :((G.extMode==='control'||G.extMode==='demolition')?(ag.alien?'#FF6B61':'#5AA9FF')
              :(G.extMode==='escort'?(ag._isVip?'#FBBF24':(ag.alien?'#FF6B61':'#5AA9FF'))
                :(ag.alien?'#FF8A7A':'#9AA6B4')));
          const kd=st.d>0?(st.k/st.d).toFixed(1):(st.k>0?st.k.toFixed(1):'0.0');
          const aliveTxt=(!ag.alive)?'淘汰':(ag.downed?'倒地':'存活');
          const isEcon=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G));
          const dispScore=isEcon
            ? Math.floor(Math.max(st.score||0, ag._creditsEarned||0))
            : Math.floor(st.score||0);
          rows.push({
            ag, isMe,
            name:(tagName?tagName(ag):(ag.name||('#'+(i+1)))),
            camp, campCol,
            score:dispScore,
            credits:isEcon?Math.max(0,Math.round(ag._credits||0)):null,
            k:st.k|0, d:st.d|0, a:st.a|0, kd,
            dmg:Math.floor(st.dmg||0),
            alive:!!(ag.alive&&!ag.downed),
            aliveTxt
          });
        }
        rows.sort((x,y)=>(y.score-x.score)||(y.k-x.k)||(y.dmg-x.dmg));
        const myIdx=rows.findIndex(r=>r.isMe);
        const meRow=myIdx>=0?rows[myIdx]:null;
        const modeTitle=G.extMode==='control'?'热点争夺'
          :(G.extMode==='demolition'?'爆破模式'
            :(G.extMode==='escort'?'护送 VIP'
              :(G.extMode==='extract'?'暗舱搜打撤'
                :(G.extMode==='escape'?'黑夜逃生'
                  :(G.extMode==='boss'?'头目围剿'
                    :(G.bioMode?'生化模式':(G.brawlMode?'人鬼大战':'经典推理')))))));

        const pw=Math.min(W-40,700);
        const rowH=24;
        const headerH=meRow?116:70;
        const ph=Math.min(H-60,headerH+rows.length*rowH+18);
        const px=(W-pw)/2, py=(H-ph)/2;

        ctx.save();
        ctx.fillStyle='rgba(4,7,12,.55)';
        ctx.fillRect(0,0,W,H);

        ctx.fillStyle='rgba(14,18,23,.95)';
        ctx.strokeStyle='rgba(184,139,74,.55)';
        ctx.lineWidth=1.4;
        ctx.beginPath();drawCutRect(ctx,px,py,pw,ph,8);ctx.fill();ctx.stroke();

        // 标题行
        ctx.font='700 15px system-ui';ctx.textAlign='left';ctx.textBaseline='middle';
        ctx.fillStyle='#F0C674';
        ctx.fillText('实时战绩 · '+modeTitle,px+18,py+22);
        ctx.font='500 11px system-ui';ctx.textAlign='right';
        ctx.fillStyle='#8EA0B5';
        ctx.fillText('松开 TAB 关闭',px+pw-18,py+22);

        let curY=py+42;
        // 我的实时战绩高亮卡
        if(meRow){
          ctx.fillStyle='rgba(212,168,98,.12)';
          ctx.strokeStyle='rgba(212,168,98,.60)';
          ctx.lineWidth=1.1;
          ctx.beginPath();drawCutRect(ctx,px+16,curY,pw-32,38,5);ctx.fill();ctx.stroke();
          ctx.font='700 12.5px system-ui';ctx.textAlign='left';
          ctx.fillStyle='#F0C674';
          ctx.fillText('★ 我的战绩 · 第 '+(myIdx+1)+' 名',px+28,curY+19);
          ctx.textAlign='right';ctx.font='600 12px system-ui';
          ctx.fillStyle='#F8FAFC';
          ctx.fillText(
            '总分 '+meRow.score+(meRow.credits!=null?(' (可用 '+meRow.credits+')'):'')+'   |   K/D/A '+meRow.k+'/'+meRow.d+'/'+meRow.a+'   |   KD '+meRow.kd+'   |   伤害 '+meRow.dmg,
            px+pw-28,curY+19
          );
          curY+=48;
        }

        // 表头
        const cRank=px+28, cName=px+56, cCamp=px+230, cScore=px+pw-255, cKda=px+pw-182, cKd=px+pw-118, cDmg=px+pw-68, cSt=px+pw-22;
        ctx.font='600 11px system-ui';ctx.fillStyle='#8EA0B5';
        ctx.textAlign='center';ctx.fillText('#',cRank,curY+10);
        ctx.textAlign='left';ctx.fillText('角色',cName,curY+10);
        ctx.fillText('阵营',cCamp,curY+10);
        ctx.textAlign='right';
        ctx.fillText('总分',cScore,curY+10);
        ctx.textAlign='center';ctx.fillText('K/D/A',cKda,curY+10);
        ctx.textAlign='right';
        ctx.fillText('KD',cKd,curY+10);
        ctx.fillText('伤害',cDmg,curY+10);
        ctx.fillText('状态',cSt,curY+10);
        ctx.strokeStyle='rgba(143,166,192,.25)';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(px+16,curY+21);ctx.lineTo(px+pw-16,curY+21);ctx.stroke();
        curY+=24;

        // 排行行
        const maxRows=Math.floor((py+ph-12-curY)/rowH);
        for(let ri=0;ri<rows.length&&ri<maxRows;ri++){
          const r=rows[ri];
          const ry=curY+ri*rowH;
          if(r.isMe){
            ctx.fillStyle='rgba(240,198,116,.13)';
            ctx.fillRect(px+16,ry,pw-32,rowH-1);
          }else if(ri%2===1){
            ctx.fillStyle='rgba(255,255,255,.025)';
            ctx.fillRect(px+16,ry,pw-32,rowH-1);
          }
          ctx.font=(r.isMe?'700':'500')+' 11.5px system-ui';
          ctx.textAlign='center';ctx.fillStyle=ri<3?'#F0C674':'#8EA0B5';
          ctx.fillText(String(ri+1),cRank,ry+rowH/2);
          ctx.textAlign='left';ctx.fillStyle=r.isMe?'#FFF3D0':'#DDE3EC';
          ctx.fillText((r.isMe?'★ ':'')+r.name,cName,ry+rowH/2);
          ctx.fillStyle=r.campCol;
          ctx.fillText(r.camp,cCamp,ry+rowH/2);
          ctx.textAlign='right';ctx.fillStyle='#F0C674';ctx.font='700 11.5px system-ui';
          ctx.fillText(String(r.score),cScore,ry+rowH/2);
          ctx.font='500 11px system-ui';ctx.textAlign='center';ctx.fillStyle='#CBD5E1';
          ctx.fillText(r.k+'/'+r.d+'/'+r.a,cKda,ry+rowH/2);
          ctx.textAlign='right';ctx.fillStyle='#CBD5E1';
          ctx.fillText(r.kd,cKd,ry+rowH/2);
          ctx.fillText(String(r.dmg),cDmg,ry+rowH/2);
          ctx.fillStyle=r.alive?'#4ADE80':'#94A3B8';
          ctx.fillText(r.aliveTxt,cSt,ry+rowH/2);
        }
        ctx.restore();
      }
      // DEV 面板刷新（墙钟 0.5s；高刷屏不再按帧数误触发）
      if(G.dev){ const now=performance.now(); if(now-(G.devAt||0)>=500){ G.devAt=now; renderDevPanel(); } }
    }
    /* paintRoomLabels：draw 拆分（纯表现层，不碰判定） */
    function paintRoomLabels(){
    // 房名
    for(const r of M.rooms){
      const cx=r.label?r.label[0]:r.rect[0]+r.rect[2]/2;
      const cy=r.label?r.label[1]+1.2:r.rect[1]+r.rect[3]/2;
      ctx.font='500 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.lineWidth=3;ctx.strokeStyle=G.lit[r.id]?'rgba(255,255,255,.8)':'rgba(10,14,20,.75)';
      const rlx=Math.round(SX(cx)), rly=Math.round(SY(cy));
      ctx.strokeText(r.name,rlx,rly);
      ctx.fillStyle=G.lit[r.id]?'rgba(18,26,36,.85)':'rgba(150,158,170,.75)';
      ctx.fillText(r.name,rlx,rly);
    }
    }
    /* paintTaskDots：draw 拆分（纯表现层，不碰判定） */
    function paintTaskDots(myLeft){
    // 任务点：他人的任务只留地面暗点；自己的任务标记画在迷雾之上（drawTaskMarkers）
    // myLeft 由调用方 draw 传入（设计者模式 26 点全算自己的，地面暗点分支自然一个都不剩）。
    for(const p of M.points){
      const idx=M.points.indexOf(p);
      if(myLeft.indexOf(idx)>=0)continue;
      ctx.beginPath();ctx.arc(SX(p.x),SY(p.y),2.2,0,7);
      ctx.fillStyle='rgba(120,130,145,.3)';ctx.fill();
    }
    }
    /* paintDamageAlerts：draw 拆分（纯表现层，不碰判定） */
    function paintDamageAlerts(T){
    /* 被破坏的设备：红色脉冲 + 倒计时，所有人都看得到（这是全船警报） */
    for(const dm of G.dmg){
      const a=0.42+0.4*(0.5+0.5*Math.sin(T*6.5));
      ctx.save();
      ctx.strokeStyle='rgba(255,90,78,'+a.toFixed(2)+')';ctx.lineWidth=2.4;
      ctx.setLineDash([5,4]);ctx.lineDashOffset=-T*20;
      ctx.beginPath();ctx.arc(SX(dm.x),SY(dm.y),1.7*VIEW.s,0,7);ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();ctx.arc(SX(dm.x),SY(dm.y),0.55*VIEW.s,0,7);
      ctx.fillStyle='rgba(255,70,58,'+a.toFixed(2)+')';ctx.fill();
      ctx.restore();
      ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.lineWidth=3;ctx.strokeStyle='rgba(22,4,4,.9)';
      const s='故障 '+Math.max(0,Math.ceil(dm.left))+'s';
      ctx.strokeText(s,SX(dm.x),SY(dm.y)-2.2*VIEW.s);
      ctx.fillStyle='#FF9A90';ctx.fillText(s,SX(dm.x),SY(dm.y)-2.2*VIEW.s);
    }
    }
    /* 小地图：照蓝图风格重画 —— 房间轮廓 + 连接通道 + 舱室名 + 任务点图例 */
    /* 小地图静态层离屏缓存（2026-11-14）：公开依据 docs/ASSET_GOVERNANCE.md §14.4
       MDN「Pre-render similar primitives on an off-screen canvas」「Use multiple layered canvases」。
       静态蓝图（面板/网格/走廊/房间轮廓+中文短名/管道/任务点）只在尺寸、灯光三态、
       自身任务变化时重建；脉冲、故障、机器人巡逻位、相机点等动态标记仍每帧画。
       只改表现层，不碰任何判定 / 数值 / 事件。 */
    const MINI={key:'',c:null,w:0,h:0,_devEl:null,_devH:0,_devTs:0};
    function drawMini(target){
      const isMob=document.documentElement.dataset.mobile==='1';
      if(isMob&&!target&&document.documentElement.dataset.mapOpen!=='1')return;
      const w=isMob
        ? Math.min(340,Math.max(200,Math.round(Math.min(innerWidth*0.56,(innerHeight-72)*M.bounds.w/M.bounds.h))))
        : Math.min(300,Math.max(220,Math.round(innerWidth*0.19)));
      const k=w/M.bounds.w, mh=M.bounds.h*k;
      const padT=18, legH=22;
      const h=mh+padT+legH;
      const x=isMob?Math.round((innerWidth-w)/2):innerWidth-w-16;
      const T=performance.now()/1000;
      if(!isMob&&typeof document!=='undefined'&&(T-MINI._devTs>0.8||!MINI._devEl)){
        MINI._devTs=T;
        MINI._devEl=MINI._devEl&&MINI._devEl.isConnected?MINI._devEl:document.getElementById('dev');
        MINI._devH=(MINI._devEl&&!MINI._devEl.classList.contains('hide'))?(MINI._devEl.offsetHeight||0):0;
      }
      const _devH=isMob?0:MINI._devH;
      const y=isMob?Math.max(12,Math.round((innerHeight-h)/2)):Math.max(16,_devH+14), my=y+padT;
      const mine=G.spectMode?[]:G.me.tasks.slice(G.me.tIdx);
      const c=target||ctx;
      c.save();
      if(target){
      /* 面板 */
      c.fillStyle='rgba(14,18,23,.94)';c.strokeStyle='#5A6675';c.lineWidth=1.2;
      c.beginPath();drawCutRect(c,x-6,y-6,w+12,h+12,6);c.fill();c.stroke();
      c.fillStyle='rgba(196,214,232,.7)';c.font='600 9.5px system-ui';
      c.textAlign='left';c.textBaseline='middle';
      /* 终结者时刻：小地图标题带上"你是谁"——身份已经公开，玩家不必再记
         （这里只标自己的阵营，**不透视别人的位置**：亮身份 ≠ 开全图）。 */
      const _myCamp=(G.extMode==='control'||G.extMode==='demolition')?(G.me.alien?'红队':'蓝队')
        :(G.extMode==='escort'?(G.me._isVip?'博士':(G.me.alien?'伏击':'护卫'))
          :(G.extMode==='boss'?'小队':(G.me.alien?'内鬼':'人类')));
      c.fillText('船体蓝图'+(G.spectMode?' · 旁观视角':(G.revealAll?(' · 你是'+_myCamp):'')),x,y+3);
      c.textAlign='right';c.fillStyle='rgba(120,138,158,.7)';
      c.fillText(M.bounds.w+' × '+M.bounds.h,x+w,y+3);
      /* 蓝图网格 */
      c.strokeStyle='rgba(110,140,170,.07)';c.lineWidth=.5;
      for(let gx=10;gx<M.bounds.w;gx+=10){
        c.beginPath();c.moveTo(x+gx*k,my);c.lineTo(x+gx*k,my+mh);c.stroke();
      }
      for(let gy=10;gy<M.bounds.h;gy+=10){
        c.beginPath();c.moveTo(x,my+gy*k);c.lineTo(x+w,my+gy*k);c.stroke();
      }
      /* 通道：先粗后细，按每条走廊实际宽度 c.w 绘制 */
      for(const cor of M.corridors){
        const cw=cor.w||CW;
        c.strokeStyle=G.corrLit?'rgba(176,192,208,.42)':'rgba(92,104,118,.30)';
        c.lineWidth=Math.max(3,cw*k*.92);c.lineCap='butt';c.lineJoin='round';
        c.beginPath();cor.pts.forEach((p,i)=>i?c.lineTo(x+p[0]*k,my+p[1]*k):c.moveTo(x+p[0]*k,my+p[1]*k));c.stroke();
        c.strokeStyle=G.corrLit?'rgba(220,234,246,.55)':'rgba(130,142,156,.22)';
        c.lineWidth=1;
        c.beginPath();cor.pts.forEach((p,i)=>i?c.lineTo(x+p[0]*k,my+p[1]*k):c.moveTo(x+p[0]*k,my+p[1]*k));c.stroke();
      }
      /* 房间轮廓：小地图空间有限，用短名 + 描边保证越界也读得清 */
      const SHORT={bridge:'会议室',warehouse:'仓库',ecosys:'生态舱',engine:'引擎',power:'配电',transit:'食堂',cam:'监控',med:'医疗',armory:'军械',fun:'娱乐'};
      for(const r of M.rooms){
        c.beginPath();
        r.poly.forEach((p,i)=>{const px=x+p[0]*k,py=my+p[1]*k; i?c.lineTo(px,py):c.moveTo(px,py);});
        c.closePath();
        const lit=G.lit[r.id];
        c.fillStyle=lit?'rgba(198,209,222,.86)':'rgba(48,57,69,.90)';c.fill();
        c.strokeStyle=lit?'rgba(240,247,255,.75)':'rgba(120,136,154,.55)';
        c.lineWidth=lit?1.1:.8;c.stroke();
        const lx=x+(r.label?r.label[0]:r.rect[0]+r.rect[2]/2)*k;
        const ly=my+(r.label?r.label[1]:r.rect[1]+r.rect[3]/2)*k;
        const nm=SHORT[r.id]||r.name;
        c.font='600 '+Math.max(7,Math.round(k*2.5))+'px system-ui';
        c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
        c.strokeStyle=lit?'rgba(236,243,250,.92)':'rgba(7,12,18,.88)';
        c.lineWidth=1.6;c.strokeText(nm,lx,ly);
        c.fillStyle=lit?'#1D2632':'rgba(190,204,220,.92)';
        c.fillText(nm,lx,ly);
      }
      /* 管道 / 静态设施 / 任务点（机器人巡逻位属动态层，见下） */
      for(const q of M.pipes){
        c.save();c.translate(x+q.x*k,my+q.y*k);c.rotate(Math.PI/4);
        c.fillStyle='#B9A3FF';c.strokeStyle='#141124';c.lineWidth=1;
        c.fillRect(-2.1,-2.1,4.2,4.2);c.strokeRect(-2.1,-2.1,4.2,4.2);c.restore();
      }
      for(const f of M.facility){
        if(f.kind==='medbot'||f.kind==='secbot')continue;
        c.fillStyle=f.kind==='breaker'?'#D4A862':'#8FA86B';
        c.beginPath();c.arc(x+f.x*k,my+f.y*k,1.8,0,7);c.fill();
      }
      for(const p of M.points){
        const idx=M.points.indexOf(p), isMine=mine.indexOf(idx)>=0;
        const hard=p.kind==='hard';
        if(!isMine){
          c.fillStyle=hard?'rgba(224,87,79,.22)':'rgba(77,143,209,.22)';
          c.beginPath();c.arc(x+p.x*k,my+p.y*k,1.1,0,7);c.fill();
          continue;
        }
        c.fillStyle=hard?'#E0574F':'#5AA7EE';
        c.beginPath();c.arc(x+p.x*k,my+p.y*k,2.0,0,7);c.fill();
        c.strokeStyle='rgba(255,255,255,.85)';c.lineWidth=.8;
        c.beginPath();c.arc(x+p.x*k,my+p.y*k,2.9,0,7);c.stroke();
      }
      c.restore();return;
      }
      /* 每帧只贴缓存；key 变了才重建（灯光三态 / 自身任务 / 窗口尺寸 / dpr） */
      const key=[w,dpr,G.corrLit?1:0,M.rooms.map(r=>G.lit[r.id]?1:0).join(''),G.spectMode?1:0,mine.join(',')].join('|');
      if(MINI.key!==key||!MINI.c){
        const cc=document.createElement('canvas'),cw=w+12,ch=h+12;
        cc.width=Math.ceil(cw*dpr);cc.height=Math.ceil(ch*dpr);
        const o=cc.getContext('2d');
        o.setTransform(dpr,0,0,dpr,-(x-6)*dpr,-(y-6)*dpr);
        drawMini(o);
        MINI.key=key;MINI.c=cc;MINI.w=cw;MINI.h=ch;
      }
      ctx.drawImage(MINI.c,x-6,y-6,MINI.w,MINI.h);
      /* 机器人巡逻位：坐标每帧变，不能进静态缓存 */
      for(const f of M.facility){
        if(f.kind!=='medbot'&&f.kind!=='secbot')continue;
        const bp=botPos(f.kind);
        const dead=(f.kind==='medbot'?!!G.medbotDead:!!G.secbotDead);
        if(G.extMode==='escort'&&!dead){
          const isMeAmb=!!(!G.spectMode&&G.me&&G.me.alien);
          ctx.fillStyle=isMeAmb?'#F87171':'#60A5FA';
        }else{
          ctx.fillStyle=dead?'rgba(148,163,184,.45)':'#8FA86B';
        }
        ctx.beginPath();ctx.arc(x+(bp?bp.x:f.x)*k,my+(bp?bp.y:f.y)*k,G.extMode==='escort'?2.2:1.8,0,7);ctx.fill();
      }
      /* 待领申请单：小地图上给圆桌一个金色脉冲，跑图时不用找 */
      if(!G.spectMode&&G.me.qualPending>0){
        const q=roundTableClaimSpot();
        if(q){
          const pu=0.45+0.35*(0.5+0.5*Math.sin(T*5));
          ctx.strokeStyle='rgba(240,198,116,'+pu.toFixed(2)+')';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.arc(x+q.x*k,my+q.y*k,3.4+1.2*Math.sin(T*5),0,7);ctx.stroke();
          ctx.fillStyle='#F0C674';
          ctx.beginPath();ctx.arc(x+q.x*k,my+q.y*k,1.7,0,7);ctx.fill();
        }
      }
      /* 故障：小地图上也给红点，跑图时不用记房间 */
      for(const dm of G.dmg){
        const pu=0.55+0.35*(0.5+0.5*Math.sin(T*6));
        ctx.fillStyle='rgba(255,90,78,'+pu.toFixed(2)+')';
        ctx.beginPath();ctx.arc(x+dm.x*k,my+dm.y*k,2.4,0,7);ctx.fill();
        ctx.strokeStyle='rgba(255,190,180,.9)';ctx.lineWidth=.8;
        ctx.beginPath();ctx.arc(x+dm.x*k,my+dm.y*k,3.6,0,7);ctx.stroke();
      }
      /* DEV / 终结者时刻 / 人鬼大战 / 写实战术模式 / 经典局最后一名异形小地图敌我点位 */
      if((G.dev||G.terminator||G.brawlMode||G.extMode||(!G.spectMode&&lastAlienEvo(G.me)))&&!G.designMode){
        const fogStrict=!!(((G.brawlMode&&G.brawlFog)||(G.extMode&&G.extVis>=1))&&!G.dev&&!G.spectMode);
        for(const a of G.agents){
          if(a===G.me)continue;
          const isHero=!!((G.bioMode&&a._brawlUlt)||(G.extMode==='escort'&&a._isVip))&&a.alive&&!a.downed;
          const iff=iffOf(a);
          const isAlly=!!(iff&&iff.kind==='ally');
          if(fogStrict&&!isHero&&!isAlly&&!canSee(a))continue;
          if(!G.dev&&(!a.alive||a.downed))continue;
          const bp=bodyPos(a);
          const mx=x+(bp?bp[0]:a.x)*k, my2=my+(bp?bp[1]:a.y)*k;
          if(isHero){
            const hp=0.5+0.4*Math.sin(T*6);
            ctx.strokeStyle='rgba(240,198,116,'+hp.toFixed(2)+')';ctx.lineWidth=1.2;
            ctx.beginPath();ctx.arc(mx,my2,4.2,0,7);ctx.stroke();
          }
          ctx.fillStyle=isHero?'#E0B66E':(!a.alive?'rgba(154,166,180,.65)'
            :(iff?(iff.kind==='foe'?'#FF5252':(iff.kind==='ally'?'#4DA3FF':'#E0B66E')):(a.alien?'#E0574F':'#DDE3EC')));
          ctx.beginPath();ctx.arc(mx,my2,isHero?2.8:((G.brawlMode||G.extMode)?2.3:1.7),0,7);ctx.fill();
        }
      }
      /* 扩展模式小地图叠加层（撤离点 / 应急电闸 / 毒圈 / VIP路线 / 热点归属） */
      if(G.extMode&&global.SKModes){
        const _mMini=global.SKModes.get(G.extMode);
        if(_mMini&&_mMini.drawMiniOverlay){
          try{
            ctx.save();
            ctx.beginPath();ctx.rect(x-4,my-2,w+8,mh+4);ctx.clip();
            _mMini.drawMiniOverlay({G,M,ctx,x,y:my,k,w,mh,roomNameById},T);
            ctx.restore();
          }catch(_){}
        }
      }
      /* 自己 / 旁观相机：金色脉冲 */
      const focus=camFocus();
      const myx=x+focus.x*k, myy=my+focus.y*k;
      const pulse=0.45+0.3*(0.5+0.5*Math.sin(T*4.2));
      ctx.strokeStyle='rgba(240,198,116,'+pulse.toFixed(2)+')';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(myx,myy,5.5,0,7);ctx.stroke();
      ctx.fillStyle=G.spectMode?'#9AA6B4':(G.me.alive?'#E0B66E':'#9AA6B4');
      ctx.beginPath();ctx.arc(myx,myy,2.6,0,7);ctx.fill();
      /* 图例 */
      const ly=y+h-7;
      ctx.font='500 8.5px system-ui';ctx.textAlign='left';ctx.textBaseline='middle';
      let lx=x;
      const dot=(col)=>{ctx.fillStyle=col;ctx.beginPath();ctx.arc(lx,ly,2,0,7);ctx.fill();lx+=6;};
      const label=(t)=>{ctx.fillStyle='rgba(170,184,200,.9)';ctx.fillText(t,lx,ly);lx+=ctx.measureText(t).width+10;};
      dot('#E0574F');label('高难 2分');
      dot('#5AA7EE');label('普通 1分');
      ctx.save();ctx.translate(lx,ly);ctx.rotate(Math.PI/4);ctx.fillStyle='#A896FF';ctx.fillRect(-1.6,-1.6,3.2,3.2);ctx.restore();
      lx+=6;ctx.fillStyle='rgba(170,184,200,.9)';ctx.fillText('管道',lx,ly);
      ctx.restore();
    }

    /* 视野：幽灵/DEV 全知；活人 = 所在亮房 + 7 格手电锥 + 近身感知圈 */

    let FOG=null;
    function drawFog(){
      G=R.getG(); if(!G)return;
      if(!G.fogOn||!G.me.alive||G.dev||G.camMode==='map'||(!G.spectMode&&lastAlienEvo(G.me)))return;
      const me=G.me;
      const curDpr=R.getDpr ? R.getDpr() : dpr;
      /* 手机端迷雾使用 0.5× 半分辨率离屏画布，像素填充降为 1/4，视觉几乎无差但帧率大幅提升 */
      const fogScale=isMobRender ? 0.5 : 1;
      const fw=Math.max(1,Math.round(cv.width*fogScale)), fh=Math.max(1,Math.round(cv.height*fogScale));
      if(!FOG||FOG.width!==fw||FOG.height!==fh){
        FOG=document.createElement('canvas');FOG.width=fw;FOG.height=fh;
      }
      const o=FOG.getContext('2d');
      if(!o)return;   /* 低内存设备拿不到全屏遮罩上下文：跳过迷雾，别让 draw() 每帧抛错 */
      o.setTransform(1,0,0,1,0,0);o.clearRect(0,0,FOG.width,FOG.height);
      o.setTransform(curDpr*fogScale,0,0,curDpr*fogScale,0,0);
      /* 迷雾分两段（2026-11-03 用户裁定："除舱室以外的地方要能看见"）：
         ① 整屏按 roomMask 铺满遮蔽（舱室维持原暗度 —— 没进去的舱室仍然是暗的）；
         ② 只在**未拉闸**时，把非舱室区域（走廊 + 船体背景）的遮蔽整体压到 corridorMask，
            再把每个舱室 poly 补暗回 roomMask。
         这样"勉强看得清路上有什么"落地成表现层，而 `visibleAt` 一个字节都没改：
         单位与尸体在进入迷雾之前就被 `canSee()` 裁掉了（见 drawAgents 与尸体分支），
         所以压淡遮蔽**不会**让人透雾可见，也不会给任何一方增加视野。
         断电（lightState===2）时第②步整体跳过 —— 这就是"前提是没拉闸"。 */
      const SM=(SKSanity.SIGHT.fog||{});
      const roomMask=SM.roomMask, corrMask=SM.corridorMask;
      const isBlackout=(G.lightState===2);
      const baseMask=isBlackout?(SM.blackoutMask!=null?SM.blackoutMask:0.955):roomMask;
      o.fillStyle=(isBlackout?'rgba(2,3,6,':'rgba(4,6,10,')+baseMask+')';o.fillRect(0,0,innerWidth,innerHeight);
      if(!isBlackout&&corrMask<roomMask){
        /* 船体外部结构背景区保持清晰可见（hullMask=0.22），走廊维持 corrMask，未探索舱室维持 roomMask */
        const hullMask=Math.min(corrMask,0.22);
        o.globalCompositeOperation='destination-out';
        o.globalAlpha=1-hullMask/roomMask;
        o.fillStyle='#000';o.fillRect(0,0,innerWidth,innerHeight);
        o.globalAlpha=1;o.globalCompositeOperation='source-over';
        if(corrMask>hullMask){
          const keepCorr=1-(1-corrMask)/(1-hullMask);
          o.strokeStyle='rgba(4,6,10,'+keepCorr.toFixed(3)+')';
          o.lineCap='butt';o.lineJoin='round';
          for(const c of M.corridors){
            o.lineWidth=(c.w||CW)*VIEW.s;
            o.beginPath();c.pts.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));
            o.stroke();
          }
        }
        const keepRoom=1-(1-roomMask)/(1-hullMask);
        o.fillStyle='rgba(4,6,10,'+keepRoom.toFixed(3)+')';
        for(const r of M.rooms){
          o.beginPath();r.poly.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));
          o.closePath();o.fill();
        }
      }
      o.globalCompositeOperation='destination-out';
      /* 断电灯带真实发光（纯表现层，零多余贴图）：
         直接沿 blender-ship.py 烘焙的真实灯带（wall_lamp 124 / corr_glow 34 / 门缝门槛灯 24）
         在黑幕上做两层柔和减雾：灯芯处透出原底图真实灯带（0.70），周边 1.5~1.9 格柔和透出
         墙体与家具轮廓（0.22~0.25）。不叠加任何额外假灯条，也不改 visibleAt / canSee。 */
      if(isBlackout){
        _ensureBlackoutStrips();
        const s=VIEW.s, W=innerWidth, H=innerHeight, pad=120;
        const punchStrip=(wx,wy,len,rot,radTiles,corePeak,spillPeak)=>{
          const cx=SX(wx), cy=SY(wy);
          if(cx<-pad||cx>W+pad||cy<-pad||cy>H+pad)return;
          const rx=Math.max(14,(len*0.55+radTiles)*s);
          const ry=Math.max(12,radTiles*s);
          o.save();
          o.translate(cx,cy);o.rotate(rot);
          /* 外层柔光溢散：让灯带旁边物体隐约可见（0.20~0.25） */
          o.save();
          o.scale(rx,ry);
          const rg=o.createRadialGradient(0,0,0,0,0,1);
          rg.addColorStop(0,'rgba(0,0,0,'+spillPeak.toFixed(3)+')');
          rg.addColorStop(0.55,'rgba(0,0,0,'+(spillPeak*0.42).toFixed(3)+')');
          rg.addColorStop(1,'rgba(0,0,0,0)');
          o.fillStyle=rg;
          o.beginPath();o.arc(0,0,1,0,Math.PI*2);o.fill();
          o.restore();
          /* 内芯：直接透出底图里 Blender 原生烘好的灯带 */
          const crx=Math.max(6,len*0.52*s), cry=Math.max(4,0.22*s);
          o.scale(crx,cry);
          const cg=o.createRadialGradient(0,0,0,0,0,1);
          cg.addColorStop(0,'rgba(0,0,0,'+corePeak.toFixed(3)+')');
          cg.addColorStop(0.65,'rgba(0,0,0,'+(corePeak*0.55).toFixed(3)+')');
          cg.addColorStop(1,'rgba(0,0,0,0)');
          o.fillStyle=cg;
          o.beginPath();o.arc(0,0,1,0,Math.PI*2);o.fill();
          o.restore();
        };
        for(const st of _BO_WALL_STRIPS){
          punchStrip(st.x,st.y,st.len,st.rot,1.85,0.72,0.24);
        }
        for(const cs of _BO_CORR_STRIPS){
          punchStrip(cs.cx,cs.cy,cs.len,cs.rot,1.45,0.58,0.20);
        }
        for(const d of (G.doors||[])){
          punchStrip(d.x,d.y,d.w||2,d.horiz?0:Math.PI/2,1.65,0.68,0.23);
        }
      }
      const r=roomAt(me.x,me.y);
      if(r&&G.lit[r.id]){
        o.beginPath();r.poly.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));o.closePath();o.fill();
        for(const c of M.corridors){
          if((c.a===r.id||c.b===r.id)&&G.corrLit){
            o.strokeStyle='#000';o.lineWidth=(c.w||CW)*VIEW.s;o.lineCap='butt';
            o.beginPath();c.pts.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));o.stroke();
          }
        }
      }
      /* 未断电时走廊默认有灯：站在亮走廊里整条揭开（与 visibleAt 的亮区规则一致），
         不再只给自己脚下点一盏 4.6 格的小灯。 */
      const meCorr=!r&&G.corrLit?inCorr(me.x,me.y):null;
      if(meCorr){
        o.strokeStyle='#000';o.lineWidth=(meCorr.w||CW)*VIEW.s;o.lineCap='butt';
        o.beginPath();meCorr.pts.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));o.stroke();
      }
      /* 视野孔：手电锥（人与异形同款 7 格 / 60°）+ 近身感知圈
         （人类暗处 2.8 格，异形暗处 3.5 格）。异形不再有全向远视野。
         站在亮舱/亮走廊里时整片已经揭开，不再叠自己的手电锥——那只会在门口拖出一块
         跟着鼠标转的亮楔形，是噪声不是信息。 */
      const ax=me.x,ay=me.y;
      if(!(r&&G.lit[r.id])&&!meCorr){
        const a0=Math.atan2(G.aimY-ay,G.aimX-ax);
        const punch=(rad,span)=>{
          const N=span>=Math.PI*2?56:40;
          o.beginPath();o.moveTo(SX(ax),SY(ay));
          for(let i=0;i<=N;i++){
            const ang=a0-span/2+span*i/N;
            let t=rad;
            for(let st=0.25;st<rad;st+=0.25){
              const px=ax+Math.cos(ang)*st,py=ay+Math.sin(ang)*st;
              if(!losNow(ax,ay,px,py)){t=st;break;}
            }
            o.lineTo(SX(ax+Math.cos(ang)*t),SY(ay+Math.sin(ang)*t));
          }
          o.closePath();o.fill();
        };
        punch(HUMAN_LIGHT_R,Math.PI/3);
        const _useAlienDark=(G.extMode!=='control'&&G.extMode!=='demolition')&&(me.alien||(G.bioMode&&me._brawlUlt));
        punch(_useAlienDark?ALIEN_DARK_R:HUMAN_DARK_R,Math.PI*2);
        o.beginPath();o.arc(SX(ax),SY(ay),1.5*VIEW.s,0,7);o.fill();
      }
      o.globalCompositeOperation='source-over';
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(FOG,0,0,cv.width,cv.height);ctx.restore();
      /* 暗舱或断电时：在手电视野锥内叠加写实暖白核心+冷青体积光束，营造真实金属光照感 */
      if(!(r&&G.lit[r.id])&&!meCorr&&global.SKPbrLight&&SKPbrLight.drawFlashlightBeam){
        const aBeam=Math.atan2(G.aimY-ay,G.aimX-ax);
        SKPbrLight.drawFlashlightBeam(ctx,SX(ax),SY(ay),aBeam,HUMAN_LIGHT_R*VIEW.s,Math.PI/3);
      }
    }
    /* 缓存 blender-ship.py 烘焙的真实灯带坐标（wall_lamp 124 / corr_glow 34），
       供 drawFog() 在断电时直接透出原底图真实灯带与周边微光（不再额外叠假灯条贴图）。 */
    let _BO_WALL_STRIPS=null, _BO_CORR_STRIPS=null;
    function _ensureBlackoutStrips(){
      if(_BO_WALL_STRIPS)return;
      _BO_WALL_STRIPS=[];
      for(const seg of (M.walls||[])){
        const ax=seg[0][0], ay=seg[0][1], bx=seg[1][0], by=seg[1][1];
        const dx=bx-ax, dy=by-ay, L=Math.hypot(dx,dy);
        if(L<4.0)continue;
        const rot=Math.atan2(dy,dx);
        const mx=(ax+bx)/2, my=(ay+by)/2;
        const nx=-dy/L, ny=dx/L;
        let ox=0, oy=0;
        for(const off of [0.6,-0.6,1.3,-1.3]){
          if(roomAt(mx+nx*off,my+ny*off)){ox=nx*(off>0?1:-1);oy=ny*(off>0?1:-1);break;}
        }
        const n=Math.max(1,Math.min(6,Math.floor(L/6.5)));
        const sl=Math.min(L/n*0.62,1.4);
        for(let i=0;i<n;i++){
          const f=(i+0.5)/n;
          _BO_WALL_STRIPS.push({x:ax+dx*f+ox*0.19, y:ay+dy*f+oy*0.19, len:sl, rot:rot});
        }
      }
      _BO_CORR_STRIPS=[];
      for(const c of (M.corridors||[])){
        const halfOff=(c.w||CW)/2-0.45;
        const pts=c.pts||[];
        for(let j=0;j<pts.length-1;j++){
          const x0=pts[j][0], y0=pts[j][1], x1=pts[j+1][0], y1=pts[j+1][1];
          const dx=x1-x0, dy=y1-y0, L=Math.hypot(dx,dy);
          if(L<=0.1)continue;
          const rot=Math.atan2(dy,dx);
          const nx=-dy/L, ny=dx/L;
          for(const side of [-1,1]){
            _BO_CORR_STRIPS.push({cx:(x0+x1)/2+nx*halfOff*side, cy:(y0+y1)/2+ny*halfOff*side, len:L, rot:rot});
          }
        }
      }
    }
    return {
      draw: draw,
      drawFog: drawFog,
      drawMini: drawMini,
      botLabelText: botLabelText,
      resetPat: function () { PAT = {}; }
    };
  }

  global.SKRender = { create: create };
})(window);

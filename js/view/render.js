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
    /* 大横幅标题：按当前模式/甲板动态生成，终结者时刻由调用方显式传入 TERMINATOR */
    function bannerModeTitle(G){
      if(!G) return '经典推理';
      if(G.tutorialMode) return '新手训练';
      if(G.bioMode){
        const mid=(M&&M.id)||'map2';
        return mid==='map1' ? '上层生化 · 内部扩散' : '下层生化 · 前线失控';
      }
      if(G.brawlMode) return '人类守卫核心';
      if(G.extMode){
        const map={control:'热点争夺',demolition:'爆破模式',escort:'护送 VIP',expedition:'探险模式',extract:'暗舱搜撤',escape:'黑夜逃生',boss:'头目围剿',br:'失压乱斗域'};
        return map[G.extMode]||'经典推理';
      }
      return '经典推理';
    }
    /* 按最大像素宽度折行（中文逐字、保留显式换行） */
    function wrapBannerLines(c, text, maxW){
      const src=String(text==null?'':text);
      const lines=[]; let cur='';
      for(let i=0;i<src.length;i++){
        const ch=src[i];
        if(ch==='\n'){ lines.push(cur); cur=''; continue; }
        const test=cur+ch;
        if(cur && c.measureText(test).width>maxW){ lines.push(cur); cur=ch; }
        else cur=test;
      }
      if(cur || !lines.length) lines.push(cur);
      return lines;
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
      losNow, losBulletNow, nearPoint, observerVisionAt, renderDevPanel, roundTableClaimSpot,
      roundTableCover, secJail, shotAimAng, supplyCoolLeft, actOffset, canSee,
      visibleAt, seatNo, tagName, corridorLampPos, pipeTint, rowForAng, dirAng, workStyle, k1,
      inCorr, roomAt, losWalls, DOOR_SCAN_TIME,
      ALIEN_DARK_R, HUMAN_DARK_R, HUMAN_LIGHT_R,
      MEDBOT_CHARGES, MEDBOT_COOLDOWN, MEDBOT_HEAL_TIME, SEC_ARC, SEC_RANGE, SEC_USES_MAX
    } = R;
    const _losBulletNow = typeof losBulletNow === 'function' ? losBulletNow : losNow;
    /* 枪口与弹道统一视觉高度（纯表现层，不动物理碰撞与 losNow；背身朝上平滑插值到 0.42） */
    const GUN_Z = 0.38;
    function gunZFor(ang){
      return Number.isFinite(ang) ? (GUN_Z + Math.max(0, -Math.sin(ang)) * 0.04) : GUN_Z;
    }
    let BREAKER_LEVER=0;
    /* A3 拆分子层：世界底图与离屏缓存（SKRenderWorldBg）、交火与声波特效（SKRenderFx） */
    const worldBg = global.SKRenderWorldBg.create({
      cv: cv, ctx: ctx, M: M, VIEW: VIEW, SX: SX, SY: SY, CW: CW, IMG: IMG,
      ready: ready, mapReady: mapReady, rtImg: rtImg, furnSprite: furnSprite,
      corridorLampPos: corridorLampPos,
      getG: function () { return G; },
      getM: function () { return M; },
      getDpr: function () { return dpr; }
    });
    const fxLayer = global.SKRenderFx.create({
      ctx: ctx, getG: function () { return G; }, getM: function () { return M; },
      SX: SX, SY: SY, VIEW: VIEW, IMG: IMG,
      ready: ready, visibleAt: visibleAt, gunZFor: gunZFor, k1: k1, drawIcon: drawIcon
    });
    /* 人形机器人：脚在 (x,y)，总高约 1.15 米（与船员视觉同高）。
       自绘而不用船员素材：设施要能随时改配色/停摆态，且机器人没有 4 向行走图。 */
    function drawRobotBody(T,x,y,s,o){
      const dead=!!o.dead, face=o.face<0?-1:1, moving=!dead&&!!o.moving;
      const swing=moving?Math.sin(T*8):0;
      /* 身体颠簸 0.03 米；停摆时头部下沉 0.1 米，腿不摆 */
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
      if(G.extMode==='escort'&&(f.kind==='medbot'||f.kind==='secbot')){
        if(dead) return f.label+' · 停摆';
        const _escBotMax=(G.botHpMax&&G.botHpMax[f.kind]!=null)?G.botHpMax[f.kind]:300;
        const _escBotHp=(G.botHp&&G.botHp[f.kind]!=null)?Math.max(0,G.botHp[f.kind]|0):_escBotMax;
        if(f.kind==='medbot') return f.label+' · 无限电量 · HP '+_escBotHp+'/'+_escBotMax;
        return f.label+' · 在线 · HP '+_escBotHp+'/'+_escBotMax;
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
      /* 激活态机器人 2 米装甲条：区分受损 1/2 与击毁 0/2 */
      if(!dead&&!prot&&(f.kind==='medbot'||f.kind==='secbot')){
        const hpMax=(G.botHpMax&&G.botHpMax[f.kind])||((SKSanity.BOT&&(f.kind==='secbot'?SKSanity.BOT.secbotHp:SKSanity.BOT.medbotHp))||2);
        const hpRaw=(G.botHp&&G.botHp[f.kind]!=null)?G.botHp[f.kind]:hpMax;
        const hpCur=Math.max(0,Math.min(hpMax,hpRaw));
        if(hpMax>12){
          /* 大血量（护送 300 血）：连续血条按比例填充，替代逐点装甲格 */
          const barW=58,barH=3,by=Math.round(y-1.36*s),bx=Math.round(sx-barW/2);
          ctx.fillStyle='rgba(14,18,23,.82)';
          ctx.fillRect(bx-2,by-2,barW+4,barH+4);
          const frac=Math.max(0,Math.min(1,hpCur/hpMax));
          if(frac>0){
            ctx.fillStyle=(frac<=0.25?'#F87171':(frac<=0.5?'#F59E0B':'#4ADE80'));
            ctx.fillRect(bx,by,Math.max(1,Math.round(barW*frac)),barH);
          }
        }else if(hpMax>=2){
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
        const _fm=2.2*s+50;
        if(x<-_fm||x>innerWidth+_fm||y<-_fm||y>innerHeight+_fm)continue;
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
               改成无人机后不再有「以机器人为圆心的 6 米圆」——它会自己飞过去，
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
      const _pW=innerWidth, _pH=innerHeight;
      for(const q of M.pipes){
        const x=SX(q.x),y=SY(q.y);
        const tint=pipeTint(q.room);
        /* 写实通风口精灵（千问贴图 + Blender 渲染，边圈已按舱室染色）。 */
        const im=IMG['pipe_'+q.room], size=1.9*s;
        if(x<-size-40||x>_pW+size+40||y<-size-40||y>_pH+size+40)continue;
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
        ctx.globalAlpha=glowA;
        const grRad=0.62*s, gst=fxLayer.getPipeGlowStamp();
        ctx.drawImage(gst,lx-grRad,ly-grRad,grRad*2,grRad*2);
        ctx.globalAlpha=1;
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
      const s=VIEW.s, im=(M&&M.id==='map2'&&ready(IMG['door_map2']))?IMG['door_map2']:IMG['door'], readyIm=ready(im);
      const LIFT=0.24*s;              /* 与墙顶在 12° 俯视下的屏幕位移对齐 */
      const _dW=innerWidth, _dH=innerHeight;
      for(const d of G.doors){
        const cx=SX(d.x), cy=SY(d.y), open=d.open;
        const len=d.w*s, dep=0.40*s;
        const _dm=Math.max(len,dep)*1.4+40;
        if(cx+_dm<0||cx-_dm>_dW||cy+_dm<0||cy-_dm>_dH)continue;
        /* 断电/破坏安检：门在有人等待时显示 2.5 秒红色扫描 */
        const scanActive=doorScanRule(d);
        const scanT=scanActive?
          Math.max(0,Math.min(DOOR_SCAN_TIME,d.scanT||0)):0;
        const scanning=scanT>0&&scanT<DOOR_SCAN_TIME;
        const locked=scanActive&&scanT<DOOR_SCAN_TIME;
        const ang=(typeof d.angle==='number'&&isFinite(d.angle))?d.angle:(d.horiz?0:Math.PI/2);
        /* 地面滑轨 / 门槛：贴地，给"这里能过去"的方向感 */
        ctx.save();
        ctx.translate(cx,cy);
        if(ang)ctx.rotate(ang);
        ctx.fillStyle='rgba(6,9,13,.55)';
        ctx.fillRect(-len/2-0.06*s,-dep/2,len+0.12*s,dep);
        ctx.fillStyle='rgba(255,176,32,.10)';
        ctx.fillRect(-len/2,-dep/2+0.5,len,Math.max(1,0.02*s));
        ctx.restore();
        /* 门顶面 */
        ctx.save();
        ctx.translate(cx,cy-LIFT);
        if(ang)ctx.rotate(ang);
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
    /* 声纹与波纹缓存已迁至 js/view/render-fx.js#SKRenderFx */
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
          /* 贴图 768²，枢轴约在底部中央 (0.5, 0.86)。按 1.9 米高绘制，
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
    /* 15 名船员 5行×4列（1024×2130，每格 256×426）实测肩关节归一化坐标 (u, v)，供 2-Bone IK 护甲手臂贴片锚定：
       Row 0=朝下行走 / Row 1=朝上背身 / Row 2=朝下默认 / Row 3=朝左行走 / Row 4=朝右行走 */
    const CREW_SHOULDER_ANCHORS = [
      { L:[0.27,0.51], R:[0.73,0.51] },
      { L:[0.27,0.51], R:[0.73,0.51] },
      { L:[0.27,0.51], R:[0.73,0.51] },
      { L:[0.37,0.52], R:[0.58,0.53] },
      { L:[0.42,0.53], R:[0.63,0.52] }
    ];
    const CREW_ARM_IMGS = (function(){
      if(typeof Image==='undefined')return {};
      const defs={ upper:['crew_arm_upper','assets/fx/crew-arm-upper.webp'], fore:['crew_arm_fore','assets/fx/crew-arm-fore.webp'], glove:['crew_arm_glove','assets/fx/crew-arm-glove.webp'] };
      const out={};
      Object.keys(defs).forEach(function(k){
        const pair=defs[k]; let loc=null;
        Object.defineProperty(out, k, {
          enumerable:true,
          get:function(){
            if(global.SKAssets&&global.SKAssets.IMG&&global.SKAssets.IMG[pair[0]])return global.SKAssets.IMG[pair[0]];
            if(global.SKAssets&&typeof global.SKAssets.loadOptional==='function')return global.SKAssets.loadOptional(pair[0],pair[1]);
            if(!loc){ loc=new Image(); loc.src=pair[1]; }
            return loc;
          }
        });
      });
      return out;
    })();
    /* 2-Bone 解析 IK 求解（返回肘关节 E 坐标）与护甲贴片绘制（上臂 + 前臂 + 战术手套） */
    function solveArmIK(sx,sy,tx,ty,L1,L2,bend){
      const dx=tx-sx, dy=ty-sy;
      const dist=Math.hypot(dx,dy);
      const maxD=Math.max(1e-3,L1+L2-0.5);
      const minD=Math.abs(L1-L2)+0.5;
      const d=Math.max(minD,Math.min(maxD,dist));
      const baseAng=Math.atan2(dy,dx);
      const cosA=Math.max(-1,Math.min(1,(L1*L1+d*d-L2*L2)/(2*L1*d)));
      const ang=baseAng+bend*Math.acos(cosA);
      return { ex:sx+Math.cos(ang)*L1, ey:sy+Math.sin(ang)*L1 };
    }
    function drawArmoredLimb(sx,sy,tx,ty,L1,L2,bend,limbH,gunAng,flipGun,isFar){
      const ik=solveArmIK(sx,sy,tx,ty,L1,L2,bend);
      const ex=ik.ex, ey=ik.ey;
      const imUp=CREW_ARM_IMGS.upper, imFo=CREW_ARM_IMGS.fore, imGl=CREW_ARM_IMGS.glove;
      const drawSeg=function(im,x0,y0,x1,y1,h,ov0,ov1){
        const ang=Math.atan2(y1-y0,x1-x0);
        const len=Math.max(2,Math.hypot(x1-x0,y1-y0));
        const flip=(Math.cos(ang)<0);
        ctx.save();
        ctx.translate(x0,y0);
        ctx.rotate(ang);
        if(flip)ctx.scale(1,-1);
        if(isFar)ctx.filter='brightness(0.84)';
        if(im&&im.complete&&im.naturalWidth>0){
          ctx.drawImage(im, -ov0, -h*0.5, len+ov0+ov1, h);
        }else{
          ctx.fillStyle=isFar?'#2B3644':'#3A4858';
          ctx.strokeStyle='#151A22';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.roundRect(-ov0*0.5,-h*0.36,len+ov0*0.5+ov1*0.5,h*0.72,h*0.32);ctx.fill();ctx.stroke();
        }
        ctx.restore();
      };
      drawSeg(imUp, sx, sy, ex, ey, limbH*1.12, limbH*0.38, limbH*0.20);
      drawSeg(imFo, ex, ey, tx, ty, limbH*0.92, limbH*0.20, limbH*0.18);
      /* 战术手套紧贴握把/护木，沿枪身方向咬合 */
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(gunAng);
      if(flipGun)ctx.scale(1,-1);
      if(isFar)ctx.filter='brightness(0.84)';
      const gh=limbH*0.92, gw=gh*(imGl&&imGl.naturalWidth>0?(imGl.naturalWidth/Math.max(1,imGl.naturalHeight)):1.45);
      if(imGl&&imGl.complete&&imGl.naturalWidth>0){
        ctx.drawImage(imGl, -gw*0.56, -gh*0.52, gw, gh);
      }else{
        ctx.fillStyle='#232A34';ctx.strokeStyle='#11151B';ctx.lineWidth=1.1;
        ctx.beginPath();ctx.arc(0,0,limbH*0.34,0,7);ctx.fill();ctx.stroke();
      }
      ctx.restore();
    }

    function drawWeapon(a,T,layer,pose){
      if(!a.alive||a.downed)return;
      const stabAct=!!(a.act&&a.act.kind==='stab');
      const shootAct=!!(a.act&&a.act.kind==='shoot');
      const isRifleMode=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G));
      /* 护送模式：护卫方与伏击方均使用 CREW_RIFLE_4DIR 四向持枪渲染；博士（_isVip）不持枪 */
      const isGunHold=isRifleMode&&!(G.brawlMode&&!G.bioMode&&a.alien)&&!(G.bioMode&&a.alien)&&!(G.extMode==='escort'&&a._isVip);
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
      const _wa=global.SKWeaponArt||null;
      const _wId=usePistol?'pistol':((global.SKWeaponEcon&&SKWeaponEcon.getPrimaryId)?SKWeaponEcon.getPrimaryId(G,a):'rifle');
      const _isBaseRifle=(_wId==='rifle');
      /* 主武器步枪常态与射击均由 CREW_RIFLE_4DIR 真实双手持枪精灵帧接管，跳过多余叠枪 */
      if(!usePistol&&_isBaseRifle){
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

      const _waArt=_wa?_wa.getImage(_wId):null;
      const gunIm=_waArt||(usePistol?WEAPON_PISTOL_IMG:WEAPON_RIFLE_IMG);
      const gunReady=!!(gunIm&&gunIm.complete&&gunIm.naturalWidth>0);

      /* 脚步微晃 + 按武器差异化的击发后坐位移与枪口上跳 */
      const walkBob=a.moving?Math.sin(T*14)*0.025*VIEW.s:0;
      const _rec=(_wa&&typeof _wa.recoilOf==='function')?_wa.recoilOf(_wId):{ kick:usePistol?0.12:0.16, climb:usePistol?0.16:0.11 };
      let recoilPx=0, climbRad=0, flashAlpha=0, shootP=0;
      if(shootAct&&a.act.dur>0){
        const p=Math.max(0,Math.min(1,(a.act.t||0)/a.act.dur));
        shootP=p;
        const kick=Math.sin(Math.min(1,p*2.4)*Math.PI)*(1-p*0.55);
        recoilPx=kick*_rec.kick*VIEW.s;
        climbRad=-kick*_rec.climb*(ca<0?-1:1);
        if(p<0.46)flashAlpha=1-p/0.46;
      }

      const s=VIEW.s;
      const _sl=_wa?_wa.getSlot(_wId):null;
      const _hold=(_sl&&_sl.hold)||{ frontX:-0.40, backX:-0.18, lift:0.39, shoulderSide:0.20 };
      const drawAng=ang+climbRad;
      const flipY=(ca<0);

      const gLen=(_wa?_wa.worldLen(_wId):(usePistol?0.42:0.78))*s;
      const gH=gLen*(gunReady?(gunIm.naturalHeight/Math.max(1,gunIm.naturalWidth)):(_sl?_sl.hRatio:(usePistol?0.72:0.36)));
      const _gAnc=(_wa&&_wa.anchor(_wId,'grip'))||{ x:0.30, y:0.70 };
      const _fAnc=(_wa&&_wa.anchor(_wId,'fore'))||null;

      /* 胸前/肩侧持枪枢轴 + 护甲双臂 2-Bone IK（farArm 枪后 → 枪身 → nearArm 枪前 → 枪口焰）：
         - 躯干在持非步枪武器时已由 noArmSheet 擦除原垂臂，避免多出假手；
         - 武器围绕胸前舒适持枪位随瞄准角平滑旋转，双手护甲贴片通过 2-Bone IK 精准握紧握把 grip 与护木 fore。 */
      const rIdx=(pose&&pose.row>=0&&pose.row<CREW_SHOULDER_ANCHORS.length)?pose.row:2;
      const shPair=CREW_SHOULDER_ANCHORS[rIdx];
      let shLX, shLY, shRX, shRY, chestX, chestY;
      if(pose&&pose.w>0&&pose.h>0){
        shLX=pose.dx+shPair.L[0]*pose.w; shLY=pose.dy+shPair.L[1]*pose.h;
        shRX=pose.dx+shPair.R[0]*pose.w; shRY=pose.dy+shPair.R[1]*pose.h;
        chestX=pose.dx+0.50*pose.w;
        chestY=pose.dy+0.57*pose.h;
      }else{
        shLX=x-0.18*s; shLY=y-0.56*s+walkBob;
        shRX=x+0.18*s; shRY=y-0.56*s+walkBob;
        chestX=x; chestY=y-_hold.lift*s+walkBob;
      }
      const side=(ca>=0?1:-1);
      const holdDist=(usePistol?0.21:0.13)*s;
      const pinX=(isBehind?(chestX+side*_hold.shoulderSide*s):(chestX+ca*holdDist));
      const pinY=(isBehind?(chestY-0.06*s):(chestY+sa*(usePistol?0.10:0.06)*s));
      const gx=pinX-Math.cos(drawAng)*recoilPx;
      const gy=pinY-Math.sin(drawAng)*recoilPx;
      const drawX=-_gAnc.x*gLen;
      const drawY=-_gAnc.y*gH;

      /* 计算当前帧武器握把 (grip) 与护木 (fore) 的世界像素坐标 */
      const dc=Math.cos(drawAng), ds=Math.sin(drawAng);
      const toWorld=function(ax,ay){
        const lx=drawX+ax*gLen;
        const ly=(drawY+ay*gH)*(flipY?-1:1);
        return { x:gx+lx*dc-ly*ds, y:gy+lx*ds+ly*dc };
      };
      const gripW=toWorld(_gAnc.x, _gAnc.y);
      const foreW=_fAnc?toWorld(_fAnc.x, _fAnc.y):toWorld(_gAnc.x+0.06, _gAnc.y+0.04);

      /* 区分近侧肩（扣扳机握 grip）与远侧肩（托护木 fore）及肘部自然微屈方向 */
      const nearSh=(ca>=0)?{ x:shLX, y:shLY }:{ x:shRX, y:shRY };
      const farSh =(ca>=0)?{ x:shRX, y:shRY }:{ x:shLX, y:shLY };
      const L1=0.22*s, L2=0.22*s, limbH=0.145*s;
      const bendNear=(ca>=0)?1:-1;
      const bendFar =(ca>=0)?1:-1;

      /* 1) 远侧护甲手臂（位于枪身后方，托住护木/副手合握） */
      drawArmoredLimb(farSh.x, farSh.y, foreW.x, foreW.y, L1, L2, bendFar, limbH, drawAng, flipY, true);

      /* 2) 枪身本体贴图 */
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(drawAng);
      if(flipY)ctx.scale(1,-1);

      if(gunReady){
        ctx.save();
        if(!_waArt&&!usePistol&&_isBaseRifle){
          /* 仅旧兜底 rifle-icon.webp 原图朝左，需局部翻转；assets/weapons/*.webp 全部统一朝 +X */
          ctx.translate(drawX+gLen*0.5, drawY+gH*0.5);
          ctx.scale(-1, 1);
          ctx.drawImage(gunIm, -gLen*0.5, -gH*0.5, gLen, gH);
        }else{
          ctx.drawImage(gunIm, drawX, drawY, gLen, gH);
        }
        ctx.restore();
      }else if(_wa){
        /* V4.4+ 枪械站位占位轮廓：按同一枪口/枪托站位绘制 */
        ctx.save();
        ctx.translate(0, drawY+gH*0.5);
        _wa.drawLocal(ctx, _wId, drawX, gLen, s, {});
        ctx.restore();
      }else{
        ctx.fillStyle='#2B3646';
        ctx.fillRect(drawX, drawY+gH*0.28, gLen, gH*0.44);
      }
      ctx.restore();

      /* 3) 近侧护甲手臂（位于枪身前方，肩甲覆肩、手套稳握扳机握把） */
      drawArmoredLimb(nearSh.x, nearSh.y, gripW.x, gripW.y, L1, L2, bendNear, limbH, drawAng, flipY, false);

      /* 4) 开火瞬间枪身前段暖色反光 + 统一分型枪口焰 */
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(drawAng);
      if(flipY)ctx.scale(1,-1);

      /* 开火瞬间枪身前段暖色反光 + 统一分型枪口焰 + 抛壳触发 */
      if(flashAlpha>0.02){
        const mAnc=(_wa&&_wa.anchor(_wId,'muzzle'))||{ x:0.985, y:0.42 };
        const tipX=drawX+mAnc.x*gLen;
        const tipY=drawY+mAnc.y*gH;
        /* 枪口瞬时暖光反照枪身前段 */
        ctx.save();
        ctx.globalCompositeOperation='lighter';
        const rg=ctx.createRadialGradient(tipX-gLen*0.08, tipY, 0, tipX-gLen*0.08, tipY, gLen*0.52);
        rg.addColorStop(0, 'rgba(255,214,128,'+(flashAlpha*0.42).toFixed(3)+')');
        rg.addColorStop(0.55, 'rgba(255,154,58,'+(flashAlpha*0.18).toFixed(3)+')');
        rg.addColorStop(1, 'rgba(255,120,30,0)');
        ctx.fillStyle=rg;
        ctx.fillRect(drawX, drawY-gH*0.1, gLen*1.05, gH*1.2);
        ctx.restore();
        if(_wa&&typeof _wa.drawMuzzleFlash==='function'){
          _wa.drawMuzzleFlash(ctx, _wId, tipX, tipY, s, Math.min(0.999, shootP/0.46), flashAlpha);
        }else{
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
          ctx.restore();
        }
      }
      ctx.restore();

      /* 每次新击发从武器 eject 锚点抛出弹壳（无须改战斗逻辑，全模式与 Bot 通用） */
      if(shootAct&&a.act&&G&&G.fx&&G.fx.length<240){
        const curT=a.act.t||0;
        if(a._lastShellAct!==a.act||curT<(a._lastShellT||0)-0.02){
          a._lastShellAct=a.act;
          const shCfg=(_wa&&typeof _wa.shellOf==='function')?_wa.shellOf(_wId):{ kind:'brass', len:4.8, w:2.0, count:1 };
          if(shCfg&&shCfg.kind!=='none'&&(shCfg.count||1)>0){
            const eAnc=(_wa&&_wa.anchor(_wId,'eject'))||{ x:0.52, y:0.44 };
            const worldLenM=(_wa?_wa.worldLen(_wId):(usePistol?0.42:0.78));
            const forwardM=((isBehind?_hold.backX:_hold.frontX)+eAnc.x)*worldLenM;
            const exW=a.x+ca*(0.17+forwardM);
            const eyW=a.y+sa*(0.09+forwardM);
            const sideSign=(ca<0?-1:1);
            const perpAng=ang+sideSign*(Math.PI*0.52);
            const cnt=shCfg.count||1;
            for(let ci=0;ci<cnt;ci++){
              const spread=(ci-(cnt-1)*0.5)*0.26+(Math.random()-0.5)*0.34;
              const spd=1.6+Math.random()*1.15;
              const dur=0.52+Math.random()*0.20;
              G.fx.push({
                type:'shell', x:exW, y:eyW, z:(_hold.lift||0.34)+0.06,
                vx:Math.cos(perpAng+spread)*spd, vy:Math.sin(perpAng+spread)*spd,
                vz:2.1+Math.random()*0.9,
                rot:ang+(Math.random()-0.5)*1.2,
                vrot:sideSign*(13+Math.random()*11),
                t:dur, dur:dur,
                kind:shCfg.kind, slen:shCfg.len||4.8, sw:shCfg.w||2.0
              });
            }
          }
        }
        a._lastShellT=curT;
      }
    }

    /* 交火/任务/设施特效层（drawFx / paintFx*）已迁至 js/view/render-fx.js#SKRenderFx */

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
      if(isMe&&!G.spectMode)return Math.round(y);
      x=Math.round(x); y=Math.round(y);
      const no=seatNo(a), nm=a.name;
      ctx.save();
      ctx.font='600 10.5px system-ui';
      const wNo=textW(no), wNm=textW(nm);
      const iff=iffOf(a);
      const roleTag='';
      const resTag='';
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

    /* 刀者红身：把行走图整张染红后按帧复用；持枪去臂躯干：零磁盘开销离屏擦除原垂臂（file:// 安全，不调用 getImageData） */
    const TINT_SHEETS={};
    const NOARM_SHEETS={};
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
    function noArmSheet(im){
      if(!im||!im.src)return im;
      const hit=NOARM_SHEETS[im.src];
      if(hit)return hit;
      try{
        const W=im.naturalWidth||im.width, H=im.naturalHeight||im.height;
        if(!W||!H)return im;
        const c=document.createElement('canvas');
        c.width=W; c.height=H;
        c.naturalWidth=W; c.naturalHeight=H; c.complete=true;
        const g=c.getContext('2d');
        g.drawImage(im,0,0);
        const ch=H/5;
        const colsEst=Math.round(W/(ch*0.6));
        const cols=colsEst>=6?colsEst:4;
        const cw=W/cols;
        g.globalCompositeOperation='destination-out';
        g.fillStyle='#000';
        for(let r=0;r<5;r++){
          for(let k=0;k<cols;k++){
            const ox=k*cw, oy=r*ch;
            if(r===0||r===1||r===2){
              /* 正面/背面：擦除左右垂臂（保留护肩上缘与腰包） */
              g.fillRect(ox+cw*0.08, oy+ch*0.48, cw*0.215, ch*0.25);
              g.fillRect(ox+cw*0.705, oy+ch*0.48, cw*0.215, ch*0.25);
            }else if(r===3){
              /* 朝左侧身：擦除前伸远臂与后侧垂手，近侧肩由护甲贴片自然覆盖 */
              g.fillRect(ox+cw*0.04, oy+ch*0.525, cw*0.315, ch*0.185);
              g.fillRect(ox+cw*0.70, oy+ch*0.62, cw*0.16, ch*0.145);
            }else if(r===4){
              /* 朝右侧身：擦除前伸远臂与后侧垂手，近侧肩由护甲贴片自然覆盖 */
              g.fillRect(ox+cw*0.645, oy+ch*0.525, cw*0.315, ch*0.185);
              g.fillRect(ox+cw*0.14, oy+ch*0.62, cw*0.16, ch*0.145);
            }
          }
        }
        NOARM_SHEETS[im.src]=c;
        return c;
      }catch(e){return im;}
    }

    /* V4.2 碰撞线框叠加审查：墙体亮青带 / 掩体红绿轮廓 / 玩家黄圈与周边不可走边界。
       只在调试开关开启时执行，默认零开销；纯 Canvas 线框，不引入任何图片或 SVG。 */
    function drawCollisionDebug(me){
      const G_=G; if(!G_)return;
      const geo=global.SKGeo; if(!geo)return;
      const s=VIEW.s;
      const rad=(geo.AGENT_R||0.30)*s;
      const baseHalf=((geo.AGENT_R||0.30)+(geo.WALL_MARGIN||0.06))*s;
      const mapHalf=(typeof M.wallHalfThick==='number'&&M.wallHalfThick>0)?M.wallHalfThick:0;
      ctx.save();
      /* 1) 墙体 / 斜墙：按真实阻挡宽度 2*(AGENT_R+WALL_MARGIN+halfW) 绘制青色阻挡带；
         对象形式单墙读取自身 halfW（缺省回退地图 wallHalfThick），{poly} 实心墙块绘制填充轮廓 */
      const segs=[];
      const polys=[];
      const wallHalfOf=function(w){
        if(w&&typeof w==='object'&&!Array.isArray(w)&&typeof w.halfW==='number'&&w.halfW>=0) return w.halfW;
        return mapHalf;
      };
      const pushGeom=function(w){
        if(!w)return;
        if(Array.isArray(w)&&w.length>=3&&Array.isArray(w[0])){ polys.push(w); return; }
        if(Array.isArray(w)&&w.length===2&&Array.isArray(w[0])&&typeof w[0][0]==='number'&&Array.isArray(w[1])&&typeof w[1][0]==='number'){
          segs.push({x1:w[0][0],y1:w[0][1],x2:w[1][0],y2:w[1][1],half:wallHalfOf(w)}); return;
        }
        if(typeof w==='object'&&!Array.isArray(w)){
          if(Array.isArray(w.poly)&&w.poly.length>=3){ polys.push(w.poly); return; }
          if(typeof w.x1==='number'&&typeof w.y1==='number'&&typeof w.x2==='number'&&typeof w.y2==='number'){segs.push({x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2,half:wallHalfOf(w)});return;}
          if(typeof w.ax==='number'&&typeof w.ay==='number'&&typeof w.bx==='number'&&typeof w.by==='number'){segs.push({x1:w.ax,y1:w.ay,x2:w.bx,y2:w.by,half:wallHalfOf(w)});return;}
          if(Array.isArray(w.a)&&Array.isArray(w.b)){segs.push({x1:w.a[0],y1:w.a[1],x2:w.b[0],y2:w.b[1],half:wallHalfOf(w)});return;}
        }
      };
      for(const w of (M.walls||[])) pushGeom(w);
      for(const w of (M.slantedWalls||[])) pushGeom(w);
      ctx.lineCap='round';
      for(const g of segs){
        const x1=SX(g.x1),y1=SY(g.y1),x2=SX(g.x2),y2=SY(g.y2);
        ctx.strokeStyle='rgba(56,225,255,0.16)'; ctx.lineWidth=(baseHalf+g.half*s)*2;
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
      for(const g of segs){
        const x1=SX(g.x1),y1=SY(g.y1),x2=SX(g.x2),y2=SY(g.y2);
        ctx.strokeStyle='rgba(120,245,255,0.92)'; ctx.lineWidth=1.4;
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
      for(const p of polys){
        ctx.beginPath();
        for(let i=0;i<p.length;i++){ const px=SX(p[i][0]),py=SY(p[i][1]); if(i===0)ctx.moveTo(px,py); else ctx.lineTo(px,py); }
        ctx.closePath();
        ctx.fillStyle='rgba(56,225,255,0.16)'; ctx.fill();
        ctx.strokeStyle='rgba(120,245,255,0.92)'; ctx.lineWidth=1.4; ctx.stroke();
      }
      /* 2) 掩体：blocksMove=true 红色半透明，false 绿色虚线 */
      for(const c of (M.cover||[])){
        const blocks=geo.coverBlocksMove?geo.coverBlocksMove(c):true;
        ctx.beginPath();
        if(Array.isArray(c.poly)&&c.poly.length>=3){
          for(let i=0;i<c.poly.length;i++){
            const px=SX(c.poly[i][0]),py=SY(c.poly[i][1]);
            if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
          }
          ctx.closePath();
        }else if(c.w>0&&c.h>0){
          ctx.rect(SX(c.x),SY(c.y),c.w*s,c.h*s);
        }else continue;
        if(blocks){
          ctx.fillStyle='rgba(255,70,70,0.16)'; ctx.fill();
          ctx.strokeStyle='rgba(255,105,105,0.92)'; ctx.lineWidth=1.3; ctx.setLineDash([]);
        }else{
          ctx.strokeStyle='rgba(110,225,130,0.92)'; ctx.lineWidth=1.2; ctx.setLineDash([5,4]);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      /* 3) 玩家真实碰撞圆（黄色）与周边不可走边界采样 */
      if(me&&!G_.spectMode){
        const px=SX(me.x),py=SY(me.y);
        ctx.strokeStyle='rgba(255,214,64,0.98)'; ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(px,py,rad,0,Math.PI*2);ctx.stroke();
        ctx.fillStyle='rgba(255,214,64,0.95)';
        ctx.beginPath();ctx.arc(px,py,2.2,0,Math.PI*2);ctx.fill();
        for(let k=0;k<24;k++){
          const a=k/24*Math.PI*2;
          const bx=me.x+Math.cos(a)*(geo.AGENT_R||0.30), by=me.y+Math.sin(a)*(geo.AGENT_R||0.30);
          if(!geo.canStand(bx,by,geo.AGENT_R||0.30)){
            ctx.fillStyle='rgba(255,70,70,0.95)';
            ctx.beginPath();ctx.arc(SX(bx),SY(by),2.4,0,Math.PI*2);ctx.fill();
          }
        }
      }
      /* 4) 玩家周边局部寻路网格不可走边界（红线） */
      if(me){
        const GS=geo.GS||0.4, R=6;
        const gx0=Math.floor((me.x-R)/GS), gx1=Math.floor((me.x+R)/GS);
        const gy0=Math.floor((me.y-R)/GS), gy1=Math.floor((me.y+R)/GS);
        const freeCell=function(gx,gy){ return geo.free((gx+0.5)*GS,(gy+0.5)*GS); };
        ctx.fillStyle='rgba(255,80,80,0.07)';
        ctx.strokeStyle='rgba(255,120,120,0.55)'; ctx.lineWidth=1;
        for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){
          if(freeCell(gx,gy))continue;
          const x0=SX(gx*GS),y0=SY(gy*GS),w=GS*s;
          ctx.fillRect(x0,y0,w,w);
          ctx.beginPath();
          if(freeCell(gx-1,gy)){ctx.moveTo(x0,y0);ctx.lineTo(x0,y0+w);}
          if(freeCell(gx+1,gy)){ctx.moveTo(x0+w,y0);ctx.lineTo(x0+w,y0+w);}
          if(freeCell(gx,gy-1)){ctx.moveTo(x0,y0);ctx.lineTo(x0+w,y0);}
          if(freeCell(gx,gy+1)){ctx.moveTo(x0,y0+w);ctx.lineTo(x0+w,y0+w);}
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function draw(dt){
      G=R.getG(); if(!G)return;
      if(R.getDpr)dpr=R.getDpr();
      const T=(G.paused&&G.pauseT)?G.pauseT:performance.now()/1000;
      const d=dt||1/60;
      if(G.camView){drawCams(T);return;}
      updateCamera();
      worldBg.drawBackground(G);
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
      worldBg.drawWorldBg({ G: G, T: T, dpr: dpr });
      /* 二图分区动态地面光池（呼吸脉冲/旋转光环，每帧随 T 刷新，位于角色层之下） */
      if(global.SKPbrLight && typeof SKPbrLight.drawZoneLights==='function'){
        SKPbrLight.drawZoneLights(ctx, M, G.lit, G.lightState===2, SX, SY, VIEW.s, T);
      }
      worldBg.drawCorridorLights(G, T);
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
          ctx.strokeText(dist.toFixed(1)+'米',dtx,dty);
          ctx.fillStyle='#FFE0A3';ctx.fillText(dist.toFixed(1)+'米',dtx,dty);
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
      // 尸体交互权限收口：仅推理模式与人鬼大战显示，生化与全部扩展模式（escort/control/demolition 等）不显示
      if(document.documentElement.dataset.mobile!=='1'&&!G.spectMode&&me.alive&&!G.meet&&!G.over&&me.doing<=0&&!G.extMode&&!G.bioMode){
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
        /* 阵营/敌我脚底光环（严格对齐物理碰撞半径 R = 0.30 米，脚底中心与物理坐标 (ax, ay) 精准重合） */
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
        /* 预先计算当前帧人物实际绘制的姿态与包围盒，供 back/本体/front 三层严格共用同一手掌坐标 */
        const _primId=(global.SKWeaponEcon&&SKWeaponEcon.getPrimaryId)?SKWeaponEcon.getPrimaryId(G,a):'rifle';
        const _useLegacyRifle4Dir=(_primId==='rifle');
        const _r4Im=_useLegacyRifle4Dir?CREW_RIFLE_4DIR[(a.i%15)+1]:null;
        const _isRifleModeHold=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G))
          &&!(G.brawlMode&&!G.bioMode&&a.alien)&&!(G.bioMode&&a.alien)&&!(G.extMode==='escort'&&a._isVip)&&((a._weaponSlot||1)!==2);
        const _isRifleShot=!!(a.act&&a.act.kind==='shoot'&&((a._weaponSlot||1)!==2));
        let _crewPose=null;
        if(ready(im)){
          const _ch=(im.naturalHeight||800)/5;
          const _colsEst=Math.round((im.naturalWidth||384)/(_ch*0.6));
          const _cols=_colsEst>=6?_colsEst:4;
          const _cw=(im.naturalWidth||384)/_cols;
          const _w=1.08*VIEW.s, _h=_w*(_ch/_cw)*0.82;
          const _holdGun=!_useLegacyRifle4Dir&&(_isRifleModeHold||_isRifleShot||((a._weaponSlot||1)===2&&!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G))));
          const _aimForRow=acting?a.act.ang:((_holdGun&&a.aim!=null)?a.aim:null);
          const _row=acting?rowForAng(a.act.ang):(a.moving?(ROW[a.dir]||0):(_aimForRow!=null?rowForAng(_aimForRow):2));
          const _fr=a.moving?(Math.floor(T*(_cols*1.55))%_cols):0;
          const _walkStride=a.moving?Math.abs(Math.sin(T*7*Math.PI/2)):0;
          const _bob=(a.doing>0?Math.sin(T*11)*0.018*VIEW.s:0)-(a.moving?_walkStride*0.03*VIEW.s:0);
          const _footX=SX(ax)+(off?off.x:0), _footY=SY(ay)+(off?off.y:0);
          _crewPose={ cw:_cw, ch:_ch, cols:_cols, w:_w, h:_h, row:_row, fr:_fr, walkStride:_walkStride, bob:_bob, footX:_footX, footY:_footY, dx:_footX-_w/2, dy:_footY-_h*0.90+_bob, holdGun:_holdGun };
        }
        /* 2.5D 背后武器层：朝上瞄准时先于角色本体绘制在肩侧后方，自然遮挡绝不穿身 */
        drawWeapon(a,T,'back',_crewPose);
        if(_useLegacyRifle4Dir&&(_isRifleShot||_isRifleModeHold)&&ready(_r4Im)){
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
          /* 与普通船员 crew-XX.webp 可见身高 0.90*s 严格 1:1 统一（rfh/rfw=1.333，hFrac=0.832 → rw=0.84*s 时可见高 0.93*s） */
          const rw=0.84*VIEW.s, rh=rw*(rfh/rfw);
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
              mapData:M, litMap:G.lit, corrLit:!!G.corrLit, isBlackout:isBo, isDark:isDarkCell, flashlight:flObj, T:T,
              stride:_strideAmt, footFrac:0.926, shadowFootFrac:0.93,
              aoRadius:_agentR*1.08*VIEW.s, shadowAlpha:0.54, fireGlow:_fireGlow,
              poseKey:'r4|' + ((a.i % 15) + 1) + '|' + rFr + '|' + safeRow + '|' + (a.moving ? Math.round(Math.sin(T*(a._ads?8.2:10.5)*((Math.cos(dirAng(a))*_rc+Math.sin(dirAng(a))*_rs)<-0.2?-1:1)+a.i*1.7)*4) : 0),
              hitFlash:(a._hitFlashT>0?Math.min(1,a._hitFlashT/0.14):0)
            });
          }else{
            const dx=footX-rw*0.5, dy=footY-rh*0.926;
            drawRiflePose(ctx,dx,dy,rw,rh);
          }
        }else if(_crewPose){
          const ch=_crewPose.ch, cols=_crewPose.cols, cw=_crewPose.cw;
          const w=_crewPose.w, h=_crewPose.h, row=_crewPose.row, fr=_crewPose.fr;
          const walkStride=_crewPose.walkStride, bob=_crewPose.bob;
          const footX=_crewPose.footX, footY=_crewPose.footY, dx=_crewPose.dx, dy=_crewPose.dy;
          const bodyIm=_crewPose.holdGun?noArmSheet(im):im;
          if(global.SKPbrLight&&SKPbrLight.drawVolumetricCrew){
            const isBo=!!(G.sab&&G.sab.kind==='blackout');
            const aRoom=M.rooms&&M.rooms.find(r=>ax>=r.rect[0]&&ax<=r.rect[0]+r.rect[2]&&ay>=r.rect[1]&&ay<=r.rect[1]+r.rect[3]);
            const isDarkCell=isBo||(aRoom&&G.lit&&!G.lit[aRoom.id]);
            const flObj=(me&&me.alive&&!me.downed&&a!==me)?{x:_rx(me),y:_ry(me),ang:(me.aim!=null?me.aim:0),range:10.5,span:0.82}:null;
            SKPbrLight.drawVolumetricCrew(ctx,bodyIm,fr,row,footX,footY,w,h,{
              scale:VIEW.s, cols:cols, wx:ax, wy:ay,
              mapData:M, litMap:G.lit, corrLit:!!G.corrLit, isBlackout:isBo, isDark:isDarkCell, flashlight:flObj, T:T,
              bob:bob, stride:walkStride, aoRadius:_agentR*VIEW.s, shadowAlpha:0.52,
              hitFlash:(a._hitFlashT>0?Math.min(1,a._hitFlashT/0.14):0)
            });
          }else{
            ctx.drawImage(bodyIm,fr*cw,row*ch,cw,ch,dx,dy,w,h);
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
        drawWeapon(a,T,'front',_crewPose);
        /* 异形玩家：出刀射程红色虚线半圆（与 inKnifeArc 同源：前方 REACH.knife 格、±90° + losNow）。
           只给玩家自己看，人类玩家不画，避免把“谁有刀”泄露给不该知道的人。
           护送模式伏击方无出刀（showKnife=false），不绘制红圈。 */
        if(a===me&&!G.spectMode&&a.alien&&a.knife>0&&G.extMode!=='escort'){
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
          a._barTopY=null;
          /* 连续血条（2026-12-23）：乱斗/生化/写实战术模式下统一绘制 58px 连续血条 + 延迟黄血残影（绿→黄→透明）+ 安全取整数值 */
          if((G.brawlMode||G.extMode)&&a.alive&&!a.downed){
            const HP_CFG=(typeof SKSanity!=='undefined'&&SKSanity.HP)||{base:100,lowFrac:0.35,trailDurSec:0.65,trailGreenFrac:0.38};
            const hpMax=Math.max(1,Math.round(G.extMode?(a._extHpMax||HP_CFG.base):(a._brawlHpMax||HP_CFG.base)));
            const hpRaw=G.extMode?(a._extHp==null?hpMax:a._extHp):(a._brawlHp==null?hpMax:a._brawlHp);
            const hpCur=(typeof SKSanity!=='undefined'&&SKSanity.hpClamp)?SKSanity.hpClamp(hpRaw,hpMax):Math.max(0,Math.min(hpMax,Math.round(hpRaw)));
            const barW=58, barH=6;
            const bx=Math.round(sxA-barW/2);
            const by=Math.round((tagY!=null?tagY:topY)-8-barH-3);a._barTopY=by;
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
        /* 右下角状态/技能冷却说明框已按用户 2026-12-28 裁定在全模式移除（角色周身小圆环 SKPlayerCdRings 与底部 #tac-hud 保留） */
      }
      if (M && M.renderHooks && typeof M.renderHooks.drawForeground === 'function') {
        M.renderHooks.drawForeground(ctx, M, SX, SY, VIEW.s, G.lightState === 2, VIEW.cx, VIEW.cy);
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
          ctx.fillText((G.bioMode?'僵尸复活 ':'内鬼复活 ')+Math.max(0,Math.ceil(a._brawlRespawnT||0))+'s',rx,ry-24);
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
          const bz=(bl.z!=null?bl.z:gunZFor(bl.ang))*VIEW.s;
          const bx=SX(bl.x), by=SY(bl.y)-bz;
          /* 借鉴 Duckov Projectile.TrailRenderer：按真实飞行距离截断尾迹，杜绝出膛倒穿枪身 */
          const maxTailTile=bl.isRifle?3.4:(bl.isBurst?2.6:2.8);
          const trav=bl.traveled!=null?bl.traveled:maxTailTile;
          const tailTile=Math.max(0.35,Math.min(maxTailTile,trav));
          const tx=SX(bl.x-Math.cos(bl.ang)*tailTile), ty=SY(bl.y-Math.sin(bl.ang)*tailTile)-bz;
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
      fxLayer.drawFx(d,T);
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
      /* 生化模式人类英雄手雷与原生爆炸序列帧特效 */
      if (G.bioMode && global.SKModes && ((G.bioGrenades && G.bioGrenades.length) || (G.bioNadeBlasts && G.bioNadeBlasts.length) || (G.bioFirePools && G.bioFirePools.length) || (G.bioSmokeClouds && G.bioSmokeClouds.length))) {
        const _ctrlDraw = global.SKModes.get('control');
        if (_ctrlDraw && typeof _ctrlDraw.drawThrowables === 'function') {
          try {
            _ctrlDraw.drawThrowables(
              { G, M, ctx, SX, SY, VIEW, canSee, visibleAt, roomNameById },
              { grenades: G.bioGrenades || [], nadeBlasts: G.bioNadeBlasts || [], firePools: G.bioFirePools || [], smokeClouds: G.bioSmokeClouds || [] },
              T
            );
          } catch (_) {}
        }
      }
      drawFog();
      /* V4.2 开发者碰撞线框审查模式：默认关闭（G.collisionDebug 仅在 Alt+C / _t.setCollisionDebug 开启时绘制） */
      if (G.collisionDebug) drawCollisionDebug(me);
      /* R3 扣血数字飘字层（在迷雾之上渲染、按可见性过滤） */
      fxLayer.drawDmgPopups(d);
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
          if(!_losBulletNow(me.x,me.y,px,py)){midT=Math.max(0.15,st-0.07);midBlocked=true;break;}
        }
        const ex=mwx+Math.cos(a0)*midT, ey=mwy+Math.sin(a0)*midT;
        const gz=gunZFor(a0)*VIEW.s;
        /* Duckov 射程色：绿=满伤（≤5 米 20 伤） / 黄=5~10 米 15 伤 / 橙=10~15 米 12 伤 / 深橙=>15 米 10 伤 / 红=超距或遮挡 */
        const overMax=!midBlocked&&aimWorldDist>maxDist;
        let aimRatio=1;
        if(!midBlocked&&!overMax&&global.SKWeaponEcon&&SKWeaponEcon.evalDamageFalloff){
          const _aimFo=SKWeaponEcon.evalDamageFalloff(1,aimWorldDist,halfDist,maxDist,bProf&&bProf.minDmgRatio!=null?bProf.minDmgRatio:0.5,bProf?bProf.falloffBands:null);
          aimRatio=(_aimFo&&_aimFo.ratio!=null)?_aimFo.ratio:1;
        }
        const inHalf=!midBlocked&&!overMax&&aimRatio<0.999;
        const inFar=!midBlocked&&!overMax&&aimRatio<0.7;
        const inLowest=!midBlocked&&!overMax&&aimRatio<0.55;
        const rangeCol=(midBlocked||overMax)?'#F87171':(inLowest?'#F97316':(inFar?'#FB923C':(inHalf?'#FACC15':'#4ADE80')));
        const rangeStroke=midBlocked?'rgba(248,113,113,.55)':(inLowest?'rgba(249,115,22,.55)':(inFar?'rgba(251,146,60,.55)':(inHalf?'rgba(250,204,21,.55)':(_adsBlend>0.25?'rgba(74,222,128,.62)':'rgba(74,222,128,.38)'))));
        ctx.setLineDash(_adsBlend>0.25?[]:[6,5]);
        ctx.beginPath();ctx.moveTo(SX(mwx),SY(mwy)-gz);ctx.lineTo(SX(ex),SY(ey)-gz);
        ctx.strokeStyle=rangeStroke;
        ctx.lineWidth=_adsBlend>0.25?1.6:1.25;
        ctx.stroke();
        ctx.setLineDash([]);
        /* 动态四向开合准星（随当前实时散布张合 + ADS 开镜大幅收紧 + 射击瞬时 punch） */
        const aimSx=(G.aimX!=null&&G.aimY!=null)?SX(G.aimX):SX(ex);
        const aimSy=(G.aimX!=null&&G.aimY!=null)?(SY(G.aimY)-gz):(SY(ey)-gz);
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
          const exs=SX(ex), eys=SY(ey)-gz;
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
        /* Duckov 准星右下角实时距离数字（米；绿=≤5 米 / 黄=5~10 米 / 橙=10~15 米 / 深橙=>15 米 / 红=超距或阻挡） */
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
      fxLayer.drawWaves(d);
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
          const _roleLabel=(G.extMode==='control'||G.extMode==='demolition')?(a.alien?'反叛军':'建制军')
            :(G.extMode==='escort'?(a._isVip?'博士':(a.alien?'伏击':'护卫'))
              :(G.extMode==='boss'?'小队':(isHero?'人类英雄':(a.alien?(G.bioMode?'僵尸':'内鬼'):'人类'))));
          let txt=tagName(a)+' · '+_roleLabel;
          if(!a.alive)txt+=' · 幽灵';
          else if(a.downed)txt+=' · 濒死';
          else if(a.detained)txt+=' · 被擒';
          const fg=isHero?'#E0B66E':(a.alien?'#FF7B72':((!G.spectMode&&a===G.me)?'#E0B66E':'#9AA6B4'));
          const sp=labelSprite(txt,fg,'rgba(8,11,16,.82)');
          const yTag=(a._barTopY!=null&&a.alive&&!a.downed)?Math.min(y,a._barTopY-3-sp.h/2):y;
          ctx.drawImage(sp.c,Math.round(SX(axL)-sp.w/2),Math.round(yTag-sp.h/2),sp.w,sp.h);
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
      if(G.camMode!=='map') drawMini(d);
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
        /* 热点模式顶部中央是比分/热点面板（y 12..98 或 98..184），命中/击杀反馈下移避免压住它；
           生化模式顶部中央有人类 VS 僵尸栏（#bio-vs），加分/击杀胶囊同样整体下移到其下缘 11px 以外 */
        let _bioFeedTop=72;
        if(G.bioMode){
          const _bv=document.getElementById('bio-vs');
          if(_bv&&_bv.style.display!=='none'){
            const _r=_bv.getBoundingClientRect();
            if(_r&&_r.height>0)_bioFeedTop=Math.max(72,Math.ceil(_r.bottom)+22);
          }
        }
        let fy=(G.extMode==='control'||G.extMode==='demolition')?((G.dev||G.spectMode)?202:116):_bioFeedTop;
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
      /* 左上角实时竞技击杀播报（仅非推理模式：人鬼 / 生化 / 全部扩展对抗模式）
         V4.4+ 全量武器标记：每条播报按真实武器 id 显示对应图标 + 武器简称（霰弹枪击杀 → 霰弹枪图标与文字） */
      if(G.arenaFeed&&G.arenaFeed.length&&(G.brawlMode||G.bioMode||G.extMode)){
        const _feedSrc={
          rifle:'assets/weapons/rifle-icon.webp',
          smg:'assets/weapons/smg-icon.webp',
          shotgun:'assets/weapons/shotgun-icon.webp',
          lmg:'assets/weapons/lmg-icon.webp',
          dmr:'assets/weapons/dmr-icon.webp',
          pistol:'assets/weapons/pistol-icon.webp',
          revolver:'assets/weapons/revolver-icon.webp',
          gun:'assets/icon-gun.webp',
          knife:'assets/icon-knife.webp',
          grenade:'assets/grenade-sprite.webp',
          molotov:'assets/molotov-sprite.webp',
          smoke:'assets/smoke-sprite.webp'
        };
        if(!global._skFeedIcons)global._skFeedIcons={};
        const _fi=global._skFeedIcons;
        for(const _fk in _feedSrc){ if(!_fi[_fk])_fi[_fk]=Object.assign(new Image(),{src:_feedSrc[_fk]}); }
        const _wShort={
          rifle:'步枪', smg:'冲锋枪', shotgun:'双管霰弹', lmg:'轻机枪', dmr:'连狙',
          revolver:'左轮', pistol:'沙鹰', gun:'手枪', knife:'近战', throw:'飞刀',
          grenade:'手雷', molotov:'燃烧瓶', smoke:'烟雾弹', tripmine:'绊雷', wall:'凝墙'
        };
        const _wTone={ grenade:'#FACC15', molotov:'#FB923C', smoke:'#A7B7C8', knife:'#E5E7EB', throw:'#E5E7EB' };
        // 动态避让左上角 HUD / 建制军框框底部，留 14px 呼吸间距
        let fy0=152;
        try{
          const _hudEl=document.getElementById('hud')||document.querySelector('.hud')||document.querySelector('#top-left');
          if(_hudEl){
            const _hr=_hudEl.getBoundingClientRect();
            if(_hr&&_hr.bottom>40&&_hr.bottom<innerHeight*0.45)fy0=Math.max(118,Math.ceil(_hr.bottom)+14);
          }
        }catch(_){}
        const fx0=16, rowH=27, gap=6;
        ctx.save();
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

          const wId=String(it.weapon||'pistol');
          const icKey=(wId==='throw')?'knife':(_feedSrc[wId]?wId:'gun');
          const icImg=_fi[icKey];
          const icOk=!!(icImg&&icImg.complete&&icImg.naturalWidth>0);
          const isPrim=(icKey==='rifle'||icKey==='smg'||icKey==='shotgun'||icKey==='lmg'||icKey==='dmr');
          const boxW=isPrim?32:(icKey==='gun'||icKey==='knife'?22:24);
          const boxH=isPrim?24:(icKey==='gun'||icKey==='knife'?22:24);
          const iW=icOk?boxW:16;
          const wTxt=_wShort[wId]||'武器';

          ctx.font='700 12px system-ui';
          const kW=ctx.measureText(it.kName).width;
          const vW=ctx.measureText(it.vName).width;
          const hsTxt=it.headshot?'[爆头]':'';
          const hsW=hsTxt?Math.ceil(ctx.measureText(hsTxt).width)+6:0;
          const ptsTxt=(it.killerIsMe&&it.pts>0)?('+'+it.pts+' 分'):'';
          const ptsW=ptsTxt?Math.ceil(ctx.measureText(ptsTxt).width)+10:0;
          ctx.font='600 10.5px system-ui';
          const wW=Math.ceil(ctx.measureText(wTxt).width)+2;
          const padL=11, padR=11, sp=7, inner=4;
          const bw=padL+kW+sp+iW+inner+wW+sp+hsW+sp+vW+padR+ptsW;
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
          ctx.font='700 12px system-ui';
          ctx.fillStyle=it.kCol||'#5AA9FF';
          ctx.fillText(it.kName,cx,cy);
          cx+=kW+sp;
          if(icOk){
            const dw0=icImg.naturalWidth, dh0=Math.max(1,icImg.naturalHeight);
            const fit=Math.min(boxW/dw0,boxH/dh0);
            const dw=dw0*fit, dh=dh0*fit;
            if(icKey==='rifle'){
              /* rifle-icon.webp 原图枪口朝左：翻转朝右，和其余朝右素材统一 */
              ctx.save();
              ctx.translate(cx+boxW/2,cy); ctx.scale(-1,1);
              ctx.drawImage(icImg,-dw/2,-dh/2,dw,dh);
              ctx.restore();
            }else{
              ctx.drawImage(icImg,cx+(boxW-dw)/2,cy-dh/2,dw,dh);
            }
          }else{
            const fbTxt=wTxt.slice(0,1);
            ctx.fillStyle=_wTone[wId]||'#9FB0C4';
            ctx.font='600 10.5px system-ui';
            ctx.fillText(fbTxt,cx+2,cy);
          }
          cx+=iW+inner;
          ctx.font='600 10.5px system-ui';
          ctx.fillStyle=_wTone[wId]||'#9FB0C4';
          ctx.fillText(wTxt,cx,cy+0.5);
          cx+=wW+sp;
          ctx.font='700 12px system-ui';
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
      /* 大横幅：淡入 0.35s / 尾段 0.7s 淡出，中间实心可读；
         宽度上限 min(86vw,760px) + 严格折行 + 1.5 行高，任何模式长文案都不溢出黑框 */
      if(G.banner&&G.banner.t>0){
        G.banner.t-=d;
        const b=G.banner;
        const fin=Math.min(1,(b.dur-b.t)/0.35);
        const fout=Math.min(1,Math.max(0,b.t)/0.7);
        const alpha=Math.max(0,Math.min(fin,fout));
        if(alpha>0.01){
          const cx=innerWidth/2;
          const maxW=Math.min(innerWidth*0.86,760);
          const padX=24, padY=16, titleH=18, gap=8;
          const bodySize=(b.text&&b.text.length>44)?16:((b.text&&b.text.length>20)?18:22);
          const title=b.title||bannerModeTitle(G);
          ctx.save();
          ctx.globalAlpha=alpha;
          ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.font='600 13px system-ui';
          const titleTxt=String(title);
          const titleW=ctx.measureText(titleTxt).width;
          ctx.font='600 '+bodySize+'px system-ui';
          const lines=wrapBannerLines(ctx,b.text,maxW-padX*2);
          const lineH=Math.round(bodySize*1.5);
          let maxLineW=0;
          for(let li=0;li<lines.length;li++){ const tw=ctx.measureText(lines[li]).width; if(tw>maxLineW) maxLineW=tw; }
          const boxW=Math.min(maxW,Math.max(280,Math.ceil(Math.max(maxLineW,titleW)+padX*2)));
          const boxH=padY+titleH+gap+lines.length*lineH+padY;
          let cy=innerHeight*0.30;
          let top=Math.max(12,Math.min(innerHeight-boxH-12,cy-boxH/2));
          const left=Math.round(cx-boxW/2);
          ctx.fillStyle='rgba(14,18,23,.94)';
          ctx.strokeStyle='rgba(212,168,98,.65)';ctx.lineWidth=1.2;
          ctx.beginPath();drawCutRect(ctx,left,top,boxW,boxH,8);ctx.fill();ctx.stroke();
          ctx.fillStyle='#F0C674';ctx.font='600 13px system-ui';
          ctx.fillText(titleTxt,cx,top+padY+titleH/2,boxW-padX*2);
          ctx.fillStyle='#FFF3D0';ctx.font='600 '+bodySize+'px system-ui';
          for(let li=0;li<lines.length;li++){
            ctx.fillText(lines[li],cx,top+padY+titleH+gap+lineH*li+lineH/2,boxW-padX*2);
          }
          ctx.restore();
        }
        if(b.t<=0)G.banner=null;
      }
      /* 战绩伤害显示：有效伤害（括号内为护盾吸收，不计入有效伤害） */
      const fmtEscDmgCell=(eff,abs)=>{const e=Math.max(0,Math.floor(eff||0)),a=Math.max(0,Math.floor(abs||0));return a>0?(e+' ('+a+')'):String(e);};
      /* 按住 Tab 实时战绩面板（全模式通用：顶部我的战绩卡片 + 下方全局实时排行） */
      if(G.tabBoard&&G.agents&&G.agents.length){
        const W=innerWidth, H=innerHeight;
        const rows=[];
        const isEscortMode=(G.extMode==='escort');
        for(let i=0;i<G.agents.length;i++){
          const ag=G.agents[i];
          if(!ag||ag._ctrlBench)continue;
          const st=ag._stat||{score:0,k:0,d:0,a:0,dmg:0,infect:0,revive:0,crate:0,task:0,search:0,voteOk:0};
          const isMe=(!G.spectMode&&ag===G.me);
          let camp=G.bioMode
            ?(ag._bioMother?'母体':(ag._bioWasHero?'英雄':(ag.alien?'僵尸':'人类')))
            :((G.extMode==='control'||G.extMode==='demolition')?(ag.alien?'反叛军':'建制军')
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
          const isEcon=!!(global.SKWeaponEcon&&typeof SKWeaponEcon.isShopEnabled==='function'&&SKWeaponEcon.isShopEnabled(G));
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
            dmgVip:Math.floor(st.dmgVip||0),
            dmgGuard:Math.floor(st.dmgGuard||0),
            dmgVipShield:Math.floor(st.dmgVipShield||0),
            dmgGuardShield:Math.floor(st.dmgGuardShield||0),
            alive:!!(ag.alive&&!ag.downed),
            aliveTxt
          });
        }
        rows.sort((x,y)=>(y.score-x.score)||(y.k-x.k)||(y.dmg-x.dmg));
        const myIdx=rows.findIndex(r=>r.isMe);
        const meRow=myIdx>=0?rows[myIdx]:null;
        const modeTitle = G.extMode==='control' ? '热点争夺'
          : G.extMode==='demolition' ? '爆破模式'
          : G.extMode==='escort' ? '护送 VIP'
          : G.extMode==='extract' ? '暗舱搜打撤'
          : G.extMode==='escape' ? '黑夜逃生'
          : G.extMode==='boss' ? '头目围剿'
          : G.bioMode ? '生化模式'
          : G.brawlMode ? '人类守卫核心'
          : '经典推理';

        const pw=Math.min(W-40,isEscortMode?860:700);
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
            '总分 '+meRow.score+(meRow.credits!=null?(' (可用 '+meRow.credits+')'):'')+'   |   K/D/A '+meRow.k+'/'+meRow.d+'/'+meRow.a+'   |   KD '+meRow.kd+'   |   伤害 '+meRow.dmg
            +(isEscortMode?('   |   对博士 '+fmtEscDmgCell(meRow.dmgVip,meRow.dmgVipShield)+' · 对护卫 '+fmtEscDmgCell(meRow.dmgGuard,meRow.dmgGuardShield)):''),
            px+pw-28,curY+19
          );
          curY+=48;
        }

        // 表头
        const cRank=isEscortMode?px+22:px+28, cName=isEscortMode?px+44:px+56, cCamp=isEscortMode?px+196:px+230;
        const cScore=isEscortMode?px+306:px+pw-255, cKda=isEscortMode?px+358:px+pw-182, cKd=isEscortMode?px+404:px+pw-118;
        const cDmg=isEscortMode?px+470:px+pw-68, cSt=isEscortMode?px+pw-18:px+pw-22;
        const cVip=px+556, cGuard=px+646;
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
        if(isEscortMode){ctx.fillText('对博士',cVip,curY+10);ctx.fillText('对护卫',cGuard,curY+10);}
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
          if(isEscortMode){
            ctx.fillStyle=(r.dmgVip>0||r.dmgVipShield>0)?'#C4B5FD':'#CBD5E1';
            ctx.fillText(fmtEscDmgCell(r.dmgVip,r.dmgVipShield),cVip,ry+rowH/2);
            ctx.fillStyle=(r.dmgGuard>0||r.dmgGuardShield>0)?'#FDBA74':'#CBD5E1';
            ctx.fillText(fmtEscDmgCell(r.dmgGuard,r.dmgGuardShield),cGuard,ry+rowH/2);
          }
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
    /* ================= 右上角战术雷达（1/4 地图视野 · 北向上不旋转 · 仅箭头转向） =================
       静态离屏缓存 MINI.c 按 2× 局部比例尺预渲染完整地图（仅灯光/模式/地图/任务变化时重建）；
       视口显示世界 1/2 宽 × 1/2 高（约 52×39 米），地图层只随玩家平移、永不旋转，消除旋转晃动；
       玩家固定在雷达中心，仅金色箭头与瞄准视锥随朝向转动。 */
    const MINI={key:'',c:null,w:0,h:0,_devEl:null,_devH:0,_devTs:0,_mapId:''};
    let _radarHeading = -Math.PI / 2;      /* 无瞄准角时的箭头朝向平滑（地图不旋转） */
    let _radarPrev = { x: null, y: null, t: null };
    /* 预渲染整张地图到离屏缓存（本地坐标 0..bounds*w/h 乘 kLocal） */
    function paintRadarMap(o, M, G, mine, kLocal) {
      const k = kLocal;
      /* 走廊底面 */
      for (const cor of (M.corridors || [])) {
        const cw = cor.w || CW;
        o.strokeStyle = G.corrLit ? 'rgba(56,70,88,.82)' : 'rgba(24,30,40,.88)';
        o.lineWidth = Math.max(2.5, cw * k * 0.94); o.lineCap = 'butt'; o.lineJoin = 'round';
        o.beginPath(); cor.pts.forEach((p, i) => i ? o.lineTo(p[0] * k, p[1] * k) : o.moveTo(p[0] * k, p[1] * k)); o.stroke();
        o.strokeStyle = G.corrLit ? 'rgba(150,174,198,.26)' : 'rgba(90,104,120,.18)';
        o.lineWidth = 0.7;
        o.beginPath(); cor.pts.forEach((p, i) => i ? o.lineTo(p[0] * k, p[1] * k) : o.moveTo(p[0] * k, p[1] * k)); o.stroke();
      }
      /* 舱室底面 */
      for (const r of M.rooms) {
        o.beginPath();
        r.poly.forEach((p, i) => { const px = p[0] * k, py = p[1] * k; i ? o.lineTo(px, py) : o.moveTo(px, py); });
        o.closePath();
        const lit = G.lit[r.id];
        o.fillStyle = lit ? 'rgba(56,71,90,.90)' : 'rgba(23,29,39,.94)';
        o.fill();
        o.strokeStyle = lit ? 'rgba(120,146,174,.30)' : 'rgba(70,84,102,.24)';
        o.lineWidth = 0.55; o.stroke();
      }
      /* 掩体（高/玻璃/低/膝分色） */
      const _cMetaMap = (M.COVER_META || {}) || {};
      const _covers = M.cover || [];
      for (let ci = 0; ci < _covers.length; ci++) {
        const cv = _covers[ci]; if (!cv) continue;
        if (cv.walkable) {
          o.save(); o.setLineDash([2, 2]); o.strokeStyle = 'rgba(240,198,116,.50)'; o.lineWidth = 0.7;
          o.strokeRect(cv.x * k, cv.y * k, cv.w * k, cv.h * k); o.restore();
          continue;
        }
        const _cm = cv.kind ? _cMetaMap[cv.kind] : null;
        const tier = (cv.tier === 'high' || cv.tier === 'low' || cv.tier === 'knee' || cv.tier === 'glass')
          ? cv.tier : ((_cm && _cm.tier) || 'low');
        o.beginPath();
        if (Array.isArray(cv.poly) && cv.poly.length >= 3) {
          for (let pi = 0; pi < cv.poly.length; pi++) {
            const px = cv.poly[pi][0] * k, py = cv.poly[pi][1] * k;
            if (pi === 0) o.moveTo(px, py); else o.lineTo(px, py);
          }
          o.closePath();
        } else if (cv.w > 0 && cv.h > 0) o.rect(cv.x * k, cv.y * k, cv.w * k, cv.h * k);
        else continue;
        if (tier === 'high') { o.fillStyle = 'rgba(20,28,38,.95)'; o.strokeStyle = 'rgba(176,200,226,.78)'; o.lineWidth = 0.7; }
        else if (tier === 'glass') { o.fillStyle = 'rgba(72,188,236,.36)'; o.strokeStyle = 'rgba(130,218,252,.88)'; o.lineWidth = 0.65; }
        else if (tier === 'low') { o.fillStyle = 'rgba(108,132,158,.64)'; o.strokeStyle = 'rgba(182,202,224,.62)'; o.lineWidth = 0.55; }
        else { o.fillStyle = 'rgba(128,148,170,.32)'; o.strokeStyle = 'rgba(158,178,200,.36)'; o.lineWidth = 0.45; }
        o.fill(); o.stroke();
      }
      /* 结构墙与斜墙 */
      o.strokeStyle = 'rgba(218,232,246,.90)';
      o.lineWidth = Math.max(1.05, k * 0.40); o.lineCap = 'round';
      o.beginPath();
      const _walls = M.walls || [];
      for (let wi = 0; wi < _walls.length; wi++) { const sg = _walls[wi]; if (!Array.isArray(sg) || !sg[0] || !sg[1]) continue; o.moveTo(sg[0][0] * k, sg[0][1] * k); o.lineTo(sg[1][0] * k, sg[1][1] * k); }
      const _swalls = M.slantedWalls || [];
      for (let si = 0; si < _swalls.length; si++) { const sw = _swalls[si]; if (!Array.isArray(sw) || !sw[0] || !sw[1]) continue; o.moveTo(sw[0][0] * k, sw[0][1] * k); o.lineTo(sw[1][0] * k, sw[1][1] * k); }
      o.stroke();
      /* 房间短名 */
      const SHORT = { bridge:(M.id === 'map2' ? '主控' : '会议室'), warehouse:'仓库', ecosys:'生态', engine:'引擎', power:'配电', transit:'食堂', cam:'监控', med:'医疗', armory:'军械', fun:'娱乐', airlock:'气闸' };
      for (const r of M.rooms) {
        const lit = G.lit[r.id];
        const lx = (r.label ? r.label[0] : r.rect[0] + r.rect[2] / 2) * k;
        const ly = (r.label ? r.label[1] : r.rect[1] + r.rect[3] / 2) * k;
        const nm = SHORT[r.id] || r.name;
        o.font = '600 ' + Math.max(7.5, Math.round(k * 2.1)) + 'px system-ui';
        o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineJoin = 'round';
        o.strokeStyle = 'rgba(8,12,18,.92)'; o.lineWidth = 2.0; o.strokeText(nm, lx, ly);
        o.fillStyle = lit ? 'rgba(232,241,250,.92)' : 'rgba(154,170,188,.78)';
        o.fillText(nm, lx, ly);
      }
      /* 管道 / 静态设施 / 经典模式任务点 */
      for (const q of (M.pipes || [])) {
        o.save(); o.translate(q.x * k, q.y * k); o.rotate(Math.PI / 4);
        o.fillStyle = '#B9A3FF'; o.strokeStyle = '#141124'; o.lineWidth = 0.8;
        o.fillRect(-1.7, -1.7, 3.4, 3.4); o.strokeRect(-1.7, -1.7, 3.4, 3.4); o.restore();
      }
      for (const f of (M.facility || [])) {
        if (f.kind === 'medbot' || f.kind === 'secbot') continue;
        o.fillStyle = f.kind === 'breaker' ? '#D4A862' : '#8FA86B';
        o.beginPath(); o.arc(f.x * k, f.y * k, 1.5, 0, 7); o.fill();
      }
      if (!G.extMode && !G.brawlMode && !G.bioMode) {
        for (const p of (M.points || [])) {
          const idx = M.points.indexOf(p), isMine = mine.indexOf(idx) >= 0;
          const hard = p.kind === 'hard';
          if (!isMine) { o.fillStyle = hard ? 'rgba(224,87,79,.34)' : 'rgba(77,143,209,.34)'; o.beginPath(); o.arc(p.x * k, p.y * k, 1.0, 0, 7); o.fill(); continue; }
          o.fillStyle = hard ? '#E0574F' : '#5AA7EE'; o.beginPath(); o.arc(p.x * k, p.y * k, 1.8, 0, 7); o.fill();
          o.strokeStyle = 'rgba(255,255,255,.85)'; o.lineWidth = 0.7; o.beginPath(); o.arc(p.x * k, p.y * k, 2.6, 0, 7); o.stroke();
        }
      }
    }
    function drawMini(dtArg) {
      const isMob = document.documentElement.dataset.mobile === '1';
      if (isMob && document.documentElement.dataset.mapOpen !== '1') return;
      const T = performance.now() / 1000;
      /* 面板尺寸：桌面 220×约209（头 22 + 1/4 视野 165 + 脚 22），移动端展开态等比适配 */
      const RW = isMob ? Math.min(240, Math.max(200, Math.round(innerWidth - 24))) : 220;
      const mh = Math.round(RW * M.bounds.h / M.bounds.w);
      const headH = 22, footH = 22;
      const totalH = headH + mh + footH;
      if (!isMob && typeof document !== 'undefined' && (T - MINI._devTs > 0.8 || !MINI._devEl)) {
        MINI._devTs = T;
        MINI._devEl = MINI._devEl && MINI._devEl.isConnected ? MINI._devEl : document.getElementById('dev');
        MINI._devH = (MINI._devEl && !MINI._devEl.classList.contains('hide')) ? (MINI._devEl.offsetHeight || 0) : 0;
      }
      const _devH = isMob ? 0 : MINI._devH;
      const px0 = isMob ? Math.round((innerWidth - RW) / 2) : (innerWidth - RW - 16);
      const py0 = isMob ? Math.max(12, Math.round((innerHeight - totalH) / 2)) : Math.max(14, _devH + 12);
      const vx = px0, vy = py0 + headH, vw = RW, vh = mh;
      const mine = G.spectMode ? [] : G.me.tasks.slice(G.me.tIdx);
      const focus = camFocus() || { x: 0, y: 0 };
      const fx = focus.x || 0, fy = focus.y || 0;
      /* 仅平滑箭头朝向：位移速度 >0.15 米/秒时指向移动方向，静止保持；地图层只平移不旋转 */
      let dt = (dtArg != null && dtArg > 0) ? dtArg : 0.016;
      if (_radarPrev.t != null) dt = Math.min(0.1, Math.max(0.001, T - _radarPrev.t));
      if (_radarPrev.x != null) {
        const dx = fx - _radarPrev.x, dy = fy - _radarPrev.y;
        const moved = Math.hypot(dx, dy);
        const vxw = dx / dt, vyw = dy / dt;
        if (moved < 4 && Math.hypot(vxw, vyw) > 0.15) {
          const target = Math.atan2(vyw, vxw);
          let diff = target - _radarHeading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          _radarHeading += diff * Math.min(1, 10 * dt);
        }
      }
      _radarPrev.x = fx; _radarPrev.y = fy; _radarPrev.t = T;
      /* 局部比例尺 = 全图宽适配的 2 倍：视口正好覆盖世界 52×39 米（面积 1/4），保持原尺寸 */
      const kLocal = (RW * 2) / M.bounds.w;
      const kk = kLocal;
      const cx = px0 + RW / 2, cy = vy + mh / 2;

      /* 预渲染缓存（2× 局部比例尺）：仅地图/灯光/模式/任务/尺寸变化时重建 */
      const key = [M.id || 'map1', RW, mh, dpr, G.extMode || '', G.brawlMode ? 1 : 0, G.bioMode ? 1 : 0, G.revealAll ? 1 : 0, G.corrLit ? 1 : 0,
        M.rooms.map(r => G.lit[r.id] ? 1 : 0).join(''), G.spectMode ? 1 : 0, mine.join(',')].join('|');
      if (MINI.key !== key || !MINI.c || MINI._mapId !== M.id) {
        const cc = document.createElement('canvas');
        const cw = Math.max(1, Math.ceil(M.bounds.w * kLocal)), ch = Math.max(1, Math.ceil(M.bounds.h * kLocal));
        cc.width = Math.ceil(cw * dpr); cc.height = Math.ceil(ch * dpr);
        const o = cc.getContext('2d');
        o.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintRadarMap(o, M, G, mine, kLocal);
        MINI.key = key; MINI.c = cc; MINI.w = cw; MINI.h = ch; MINI._mapId = M.id;
      }

      ctx.save();
      /* 面板外框（切角战术框） */
      ctx.fillStyle = 'rgba(10,14,20,.94)'; ctx.strokeStyle = '#4A5B70'; ctx.lineWidth = 1.2;
      ctx.beginPath(); drawCutRect(ctx, px0 - 6, py0 - 4, RW + 12, totalH + 8, 6); ctx.fill(); ctx.stroke();
      /* 标题行 */
      ctx.fillStyle = 'rgba(196,214,232,.82)'; ctx.font = '600 9.5px system-ui';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const _myCamp = (G.extMode === 'control' || G.extMode === 'demolition') ? (G.me.alien ? '反叛军' : '建制军')
        : (G.extMode === 'escort' ? (G.me._isVip ? '博士' : (G.me.alien ? '伏击' : '护卫'))
          : (G.extMode === 'boss' ? '小队' : (G.me.alien ? (G.bioMode ? '僵尸' : '内鬼') : '人类')));
      ctx.fillText('战术雷达' + (G.spectMode ? ' · 旁观' : (G.revealAll ? (' · ' + _myCamp) : '')), px0, py0 + 8);
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(120,138,158,.8)';
      ctx.fillText(Math.round(M.bounds.w / 2) + ' × ' + Math.round(M.bounds.h / 2) + ' 米', px0 + RW, py0 + 8);

      /* 雷达视口裁剪（切角矩形） */
      ctx.save();
      ctx.beginPath(); drawCutRect(ctx, vx, vy, vw, vh, 5); ctx.clip();
      ctx.fillStyle = 'rgba(7,11,17,.94)'; ctx.fillRect(vx, vy, vw, vh);

      /* 北向上地图层：以玩家为中心平移（不旋转），保持 1/4 视野尺寸 */
      ctx.save();
      ctx.translate(cx, cy);
      ctx.drawImage(MINI.c, -fx * kk, -fy * kk, M.bounds.w * kk, M.bounds.h * kk);
      /* 动态标记（相对玩家的世界偏移，屏幕北向上） */
      for (const f of (M.facility || [])) {
        if (f.kind !== 'medbot' && f.kind !== 'secbot') continue;
        const bp = botPos(f.kind);
        const dead = (f.kind === 'medbot' ? !!G.medbotDead : !!G.secbotDead);
        let col;
        if (G.extMode === 'escort' && !dead) {
          const isMeAmb = !!(!G.spectMode && G.me && G.me.alien);
          col = isMeAmb ? '#F87171' : '#60A5FA';
        } else col = dead ? 'rgba(148,163,184,.45)' : '#8FA86B';
        const wx = bp ? bp.x : f.x, wy = bp ? bp.y : f.y;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc((wx - fx) * kk, (wy - fy) * kk, G.extMode === 'escort' ? 2.1 : 1.7, 0, 7); ctx.fill();
      }
      if (!G.spectMode && G.me.qualPending > 0) {
        const q = roundTableClaimSpot();
        if (q) {
          const pu = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(T * 5));
          const qx = (q.x - fx) * kk, qy = (q.y - fy) * kk;
          ctx.strokeStyle = 'rgba(240,198,116,' + pu.toFixed(2) + ')'; ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.arc(qx, qy, 3.2 + 1.1 * Math.sin(T * 5), 0, 7); ctx.stroke();
          ctx.fillStyle = '#F0C674'; ctx.beginPath(); ctx.arc(qx, qy, 1.6, 0, 7); ctx.fill();
        }
      }
      for (const dm of (G.dmg || [])) {
        const pu = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(T * 6));
        const dx0 = (dm.x - fx) * kk, dy0 = (dm.y - fy) * kk;
        ctx.fillStyle = 'rgba(255,90,78,' + pu.toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(dx0, dy0, 2.2, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,190,180,.9)'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.arc(dx0, dy0, 3.3, 0, 7); ctx.stroke();
      }
      if ((G.dev || G.terminator || G.brawlMode || G.extMode || (!G.spectMode && lastAlienEvo(G.me))) && !G.designMode) {
        const fogStrict = !!(((G.brawlMode && G.brawlFog) || (G.extMode && G.extVis >= 1)) && !G.dev && !G.spectMode);
        for (const a of G.agents) {
          if (a === G.me) continue;
          const isHero = !!((G.bioMode && a._brawlUlt) || (G.extMode === 'escort' && a._isVip)) && a.alive && !a.downed;
          const iff = iffOf(a);
          const isAlly = !!(iff && iff.kind === 'ally');
          if (fogStrict && !isHero && !isAlly && !canSee(a)) continue;
          if (!G.dev && (!a.alive || a.downed)) continue;
          const bp = bodyPos(a);
          const wx = bp ? bp[0] : a.x, wy = bp ? bp[1] : a.y;
          const mx = (wx - fx) * kk, my2 = (wy - fy) * kk;
          if (isHero) {
            const hp = 0.5 + 0.4 * Math.sin(T * 6);
            ctx.strokeStyle = 'rgba(240,198,116,' + hp.toFixed(2) + ')'; ctx.lineWidth = 1.1;
            ctx.beginPath(); ctx.arc(mx, my2, 3.8, 0, 7); ctx.stroke();
          }
          const rDot = isHero ? 2.5 : ((G.brawlMode || G.extMode) ? 2.2 : 1.6);
          ctx.fillStyle = isHero ? '#E0B66E' : (!a.alive ? 'rgba(154,166,180,.65)'
            : (iff ? (iff.kind === 'foe' ? '#FF5252' : (iff.kind === 'ally' ? '#4DA3FF' : '#E0B66E')) : (a.alien ? '#E0574F' : '#DDE3EC')));
          ctx.strokeStyle = 'rgba(8,12,18,.88)'; ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.arc(mx, my2, rDot, 0, 7); ctx.fill(); ctx.stroke();
        }
      }
      /* 房间短名：地图不旋转，直接水平绘制 */
      const SHORT = { bridge:(M.id === 'map2' ? '主控' : '会议室'), warehouse:'仓库', ecosys:'生态', engine:'引擎', power:'配电', transit:'食堂', cam:'监控', med:'医疗', armory:'军械', fun:'娱乐', airlock:'气闸' };
      for (const r of M.rooms) {
        const lx0 = r.label ? r.label[0] : r.rect[0] + r.rect[2] / 2;
        const ly0 = r.label ? r.label[1] : r.rect[1] + r.rect[3] / 2;
        const lx = (lx0 - fx) * kk, ly = (ly0 - fy) * kk;
        if (Math.abs(lx) > RW * 0.75 || Math.abs(ly) > mh * 0.95) continue;
        ctx.font = '600 8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(8,12,18,.94)'; ctx.lineWidth = 2.0; ctx.strokeText(SHORT[r.id] || r.name, lx, ly);
        ctx.fillStyle = G.lit[r.id] ? 'rgba(232,241,250,.92)' : 'rgba(154,170,188,.76)';
        ctx.fillText(SHORT[r.id] || r.name, lx, ly);
      }
      ctx.restore();  /* 结束地图层 */

      /* ---- 视口叠加层：中心箭头、瞄准视锥、边缘指向三角、指北针（屏幕坐标，北向上） ---- */
      let facing = _radarHeading;
      if (!G.spectMode && G.me && G.me.alive && Number.isFinite(G.me.ang)) facing = G.me.ang;
      /* 瞄准视锥：地图北向上，世界角直接对应画布角（箭头朝上几何需 -PI/2 偏移） */
      if (!G.spectMode && G.me && G.me.alive && Number.isFinite(G.me.ang)) {
        const coneR = Math.max(30, Math.min(vw, vh) * 0.40), halfFov = 0.46;
        const cg = ctx.createRadialGradient(cx, cy, 1.5, cx, cy, coneR);
        cg.addColorStop(0, 'rgba(240,198,116,.44)');
        cg.addColorStop(1, 'rgba(240,198,116,0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, coneR, facing - halfFov, facing + halfFov); ctx.closePath(); ctx.fill();
      }
      /* 超界目标边缘指引三角：热点 / 任务点 / C4 / VIP / 故障 */
      const targets = [];
      if (G.extMode === 'control' && G.modeState && Array.isArray(G.modeState.points) && G.modeState.points.length) {
        const hot = G.modeState.points[G.modeState.hotIdx || 0];
        if (hot) {
          const hcol = hot.contested ? '#F0C674' : (hot.controller === 'human' ? '#5AA7FF' : (hot.controller === 'alien' ? '#FF5252' : '#E0B66E'));
          targets.push({ rx: (hot.x - fx) * kk, ry: (hot.y - fy) * kk, color: hcol, always: true });
        }
      }
      if (G.modeState && G.modeState.bomb && G.modeState.bomb.x != null) {
        targets.push({ rx: (G.modeState.bomb.x - fx) * kk, ry: (G.modeState.bomb.y - fy) * kk, color: '#FF5252' });
      }
      for (const a of (G.agents || [])) {
        if (a && a._isVip && a.alive && !a.downed) {
          targets.push({ rx: (a.x - fx) * kk, ry: (a.y - fy) * kk, color: '#F0C674' });
        }
      }
      if (!G.spectMode && G.me && !G.extMode && !G.brawlMode && !G.bioMode) {
        for (const idx of mine) {
          const p = M.points[idx]; if (!p) continue;
          targets.push({ rx: (p.x - fx) * kk, ry: (p.y - fy) * kk, color: p.kind === 'hard' ? '#E0574F' : '#5AA7EE' });
        }
      }
      for (const dm of (G.dmg || [])) {
        targets.push({ rx: (dm.x - fx) * kk, ry: (dm.y - fy) * kk, color: '#FF6B61' });
      }
      const hwIn = vw / 2 - 11, hhIn = vh / 2 - 11;
      for (const tg of targets) {
        const rx = tg.rx, ry = tg.ry;
        const inside = Math.abs(rx) <= hwIn && Math.abs(ry) <= hhIn;
        if (inside) {
          if (tg.always) {
            ctx.fillStyle = tg.color; ctx.strokeStyle = 'rgba(8,12,18,.9)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(cx + rx, cy + ry, 4.0, 0, 7); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.arc(cx + rx, cy + ry, 7.0, 0, 7); ctx.strokeStyle = tg.color; ctx.lineWidth = 1.2; ctx.stroke();
          }
          continue;
        }
        const ax = Math.abs(rx) < 1e-6 ? 1e-6 : Math.abs(rx), ay = Math.abs(ry) < 1e-6 ? 1e-6 : Math.abs(ry);
        const sc = Math.min(hwIn / ax, hhIn / ay);
        const ex = cx + rx * sc, ey = cy + ry * sc;
        const ang = Math.atan2(ry, rx);
        ctx.save();
        ctx.translate(ex, ey); ctx.rotate(ang);
        ctx.fillStyle = tg.color; ctx.strokeStyle = 'rgba(8,12,18,.9)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(8.5, 0); ctx.lineTo(-4.5, -4.6); ctx.lineTo(-4.5, 4.6); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      /* 固定指北标：地图北向上，恒在视口右上角 */
      {
        const pxN = vx + vw - 14, pyN = vy + 14;
        ctx.fillStyle = 'rgba(9,13,19,.88)'; ctx.strokeStyle = 'rgba(196,214,232,.8)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(pxN, pyN, 8, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#E0B66E'; ctx.font = '700 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('N', pxN, pyN + 0.5);
      }
      /* 中心固定金色方向箭头：仅箭头随朝向旋转，地图不动 */
      const pulse = 0.45 + 0.3 * (0.5 + 0.5 * Math.sin(T * 4.2));
      ctx.strokeStyle = 'rgba(240,198,116,' + pulse.toFixed(2) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, 12.5, 0, 7); ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(facing + Math.PI / 2);    /* 箭头几何默认朝上，转为世界朝向 */
      ctx.fillStyle = G.spectMode ? '#9AA6B4' : (G.me.alive ? '#F0C674' : '#9AA6B4');
      ctx.strokeStyle = 'rgba(8,12,18,.94)'; ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(0, -10.5); ctx.lineTo(-6.8, 7.2); ctx.lineTo(0, 3.6); ctx.lineTo(6.8, 7.2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.restore();  /* 结束雷达视口裁剪 */

      /* 脚注图例 */
      ctx.fillStyle = 'rgba(120,138,158,.82)'; ctx.font = '500 8.5px system-ui';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('▲ 箭头随朝向旋转 · 地图不旋转', px0 + 2, vy + vh + footH * 0.5 + 1);
      ctx.textAlign = 'right';
      ctx.fillText('1/4 视图', px0 + RW, vy + vh + footH * 0.5 + 1);
      ctx.restore();
    }

    /* 视野：幽灵/DEV 全知；活人 = 所在亮房 + 7 米手电锥 + 近身感知圈 */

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
         在黑幕上做两层柔和减雾：灯芯处透出原底图真实灯带（0.70），周边 1.5~1.9 米柔和透出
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
          const ang=(typeof d.angle==='number'&&isFinite(d.angle))?d.angle:(d.horiz?0:Math.PI/2);
          punchStrip(d.x,d.y,d.w||2,ang,1.65,0.68,0.23);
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
         不再只给自己脚下点一盏 4.6 米的小灯。 */
      const meCorr=!r&&G.corrLit?inCorr(me.x,me.y):null;
      if(meCorr){
        o.strokeStyle='#000';o.lineWidth=(meCorr.w||CW)*VIEW.s;o.lineCap='butt';
        o.beginPath();meCorr.pts.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));o.stroke();
      }
      /* 视野孔：手电锥（人与异形同款 7 米 / 60°）+ 近身感知圈
         （人类暗处 2.8 米，异形暗处 3.5 米）。异形不再有全向远视野。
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
        if(!Array.isArray(seg)||seg.length<2||!Array.isArray(seg[0])||!Array.isArray(seg[1]))continue;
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
      resetPat: function () { worldBg.resetWbg(); }
    };
  }

  global.SKRender = { create: create };
})(window);

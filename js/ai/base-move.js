/* =============================================================
 * SKBaseMove · AI 基座机动与战术执行
 * 职责：寻路节流 / 安全撤离 / 躲枪拉扯 / 突然回头 / 尾随 / 钻管道
 * 说明：由 js/ai/night-ai.js 无损拆出；通过 peer 注册表调用兄弟模块，
 *       不改变任何运行时判定与数值。
 * ============================================================= */
(function (global) {
  'use strict';

  function create(R, peer) {
    const {
      getG, getSND, getShootK,
      inPoly, inCorr, roomAt, free, nearestFree, pathClear, randIn, roomIdAt, doorBlockedSegment, losNow, outBlocksDoing, breakerOnTime, breakerOffTime, moveSpeed, walkTo, stepMove, nearPipe, roundTableClaimSpot, supplyPoints, nearSupply, supplyCoolLeft, supplyTargetFor, hear, sabRoomOk, sabSpot, damageRoom, startFix, logEvent, credAdd, topCred, obeyTrustMul, warmMate, credBroadcast, attention, observerVisionAt, agentAimAng, aiCanSee, aiHear, noticeTaskAbandon, noticeAction, witnessAlienAction, isMate, humanishOf, aiWantsLoot, observeBody, setAct, knifeLockLeft, knife, finishDoing, secbotWouldSee, botPos, openMeeting, targetDistMul, lastAlienEvo, startTask, inKnifeArc, fireShot, knifeBot, sabotageBot, secbotRaidOk, fireShotBot, toast, litZoneAt, topSus, bodyReported, markBodyReported, nightMeetLeft, ghostTaskAllowed, GHOST_TASK_CAP, botDead, evNow, mindReset, evPush, bestSusTarget, almostFoeOf, almostFriendOf, bestAlmostTarget, bestKnownTarget, affordableAlmostShot, audSusEstimate, publicHeat, publicInfluence, identityAxis, hostileProb, beliefOf, susAdd, bodyPos, bodyHasLoot, NIGHT, DOOR_SCAN_TIME, FIX_TIME, SUPPLY_AMMO_TIME, SUPPLY_MED_TIME, SUPPLY_QUAL_TIME, BREAKER_USE_R, EV_W, SGT, HUMAN_LIGHT_R, HUMAN_DARK_R, M, SKSanity, SKTrait, SKT2Space
    } = R;

    function aiIdleRoam(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a)return;
      /* 2026-11-19 裁定：走路不留人为停顿，游荡到点即重抽（原 A12 站 4~9 秒已删） */
      if(!a.path||!a.path.length){
        let tg=null;
        if(!a.ghost&&(a.qualPending||0)>0&&(a.qual||0)<2){
          const q=roundTableClaimSpot();
          if(q&&Math.hypot(q.x-a.x,q.y-a.y)>1.8)tg=[q.x,q.y];
        }
        if(!tg){
          /* 正向移动（2026-11-03 信任聚焦）：**断电或场上有人倒下**时，
             人本能地往"我信的那一个"靠。以前只有"聊得来"(warm) 一条、且完全不读 cred，
             于是信任永远变不成动作 —— 概率与距离都沿用 WARM 的现成值，不新造数。 */
          const danger=G.lightState===2||G.agents.some(x=>x.alive&&x.downed);
          const tc=(!a.ghost&&danger)?topCred(a):null;
          let lead=tc?G.agents[tc.i]:null;
          if(lead&&(lead===a||!lead.alive||lead.downed||
              Math.hypot(lead.x-a.x,lead.y-a.y)>SKSanity.WARM.range))lead=null;
          const mate=lead||warmMate(a);
          if(mate&&Math.hypot(mate.x-a.x,mate.y-a.y)>2.2&&Math.random()<SKSanity.WARM.followChance){
            tg=[mate.x,mate.y];
            if(lead&&G.simMode&&G.simStats)G.simStats.credFollow=(G.simStats.credFollow||0)+1;
          }
        }
        /* ---- 白天结论回流到夜间走位（2026-11-01）----
           会上被谁咬得最狠（他对我的 sus 最高），夜里我会**主动躲开他**：
           不是数值加成，是行为真的变了。反过来，这条也让"他一路绕着我走"成为
           可被看见的反常，白天再拿去用。 */
        if(!tg&&!a.ghost){
          let hater=null,hs=0.45;
          for(const w of G.agents){
            if(w===a||!w.alive||w.downed)continue;
            /* 读心清零（2026-11-05）：不再读 w.mind.sus[a.i]。
               只用「他当众指认过我 / 他刚看见我在现场 / 我还带着红光」来估。 */
            const s=audSusEstimate(a,w).score;
            if(s>hs){hs=s;hater=w;}
          }
          if(hater){
            tg=safeEscapeSpot(a,hater); a._avoidHuman=hater.i;
            if(G.simStats&&G.simMode)G.simStats.avoidCount=(G.simStats.avoidCount||0)+1;
          }
        }
        if(!tg){
          /* A12：空闲目标只在本舱（七成）或邻舱里挑，锚点已内缩离墙。
             终结者时刻除中央会议室外舱门永久关闭，留在当前所在舱或中央会议室，不撞锁死门。 */
          const curR=roomAt(a.x,a.y);
          const r=G.terminator?(curR||M.rooms.find(q=>q.id==='bridge')||M.rooms[0]):SKT2Space.idleRoom(curR);
          tg=SKT2Space.idleSpot(r);
        }
        const c0=a._pathCD||0;
        walkTo(a,tg[0],tg[1]);
        /* 停顿治理（2026-11-19）：锚点走不到就同帧换一个，不站着等 1.2 秒寻路冷却 */
        if(!a.path&&(a._pathCD||0)>c0){
          const q=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          a._pathCD=0; walkTo(a,q[0],q[1]);
        }
      }
      if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
      else a.moving=false;
    }
    /* 人类 AI 幽灵（2026-11-01 改）：**不再修故障**，全力做剩余任务；
       任务进度严格受 ghostPts 额度限制（每只幽灵最多 GHOST_TASK_CAP 分），额度耗尽进入游荡。 */

    function repathToTarget(a,dt,tx,ty,key,thr){
      const dMove=thr||0.8;
      if(a.path&&a.path.length){
        const e=a.path[a.path.length-1];
        a._repathT=(a._repathT||0)+dt;
        if(a._pathFor!==key)a.path=null;
        else if(a._repathT>=0.2){
          a._repathT=0;
          if(Math.hypot(tx-e[0],ty-e[1])>=dMove)a.path=null;
        }
      }
      if(!a.path||!a.path.length){
        walkTo(a,tx,ty);
        a._pathFor=key;
        if(a.path&&a.path.length>1&&pathClear(a.x,a.y,a.path[1][0],a.path[1][1]))a.path.shift();
      }
    }

    function safeEscapeSpot(a,from){
      const G=getG(), curR=roomAt(a.x,a.y);
      const baseAng=from?Math.atan2(a.y-from.y,a.x-from.x):Math.random()*6.283;
      const curD=from?Math.hypot(a.x-from.x,a.y-from.y):0;
      const offs=[0,0.45,-0.45,0.9,-0.9,1.35,-1.35,Math.PI];
      let best=null, bestSc=-1e9;
      for(const off of offs){
        const ang=baseAng+off;
        for(const dist of [8,6,4]){
          const tx=Math.max(1,Math.min(M.bounds.w-1,a.x+Math.cos(ang)*dist));
          const ty=Math.max(1,Math.min(M.bounds.h-1,a.y+Math.sin(ang)*dist));
          if(!free(tx,ty))continue;
          if(G&&G.terminator&&roomAt(tx,ty)!==curR)continue;
          const df=from?Math.hypot(tx-from.x,ty-from.y):dist;
          const sc=df-curD-Math.abs(off)*1.2;
          if(sc>bestSc){bestSc=sc;best=[tx,ty];}
        }
      }
      if(best)return best;
      const fb=SKT2Space.idleSpot(G&&G.terminator?(curR||M.rooms[0]):SKT2Space.idleRoom(curR));
      return fb||[a.x,a.y];
    }

    function dodgeOrFlee(a,dt,threat){
      fleeTask(a,threat,true);
      if(!gunDodgeStep(a,dt)){
        const q=safeEscapeSpot(a,threat);
        walkTo(a,q[0],q[1]);
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
      }
    }

    function fleeTask(a,t,skipWalk){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const wasDoing=a._doing;
      if(wasDoing==='task'||wasDoing==='fake'||wasDoing==='fix')noticeTaskAbandon(a,wasDoing);
      a.doing=0;a._doing=null;a._taskPt=null;a._fix=null;a._rv=null;
      if(a.drag!=null)peer.releaseDragBy(a,true);
      a._fleeT=3.2+Math.random()*1.5;a._fleeFrom=t?t.i:null;
      a.path=null;a.moving=false;
      if(!skipWalk){
        const q=safeEscapeSpot(a,t);
        walkTo(a,q[0],q[1]);
      }
      if(a===G.me&&!G.spectMode)toast('内鬼正在靠近，放弃维修');
    }
    /* 出刀前的硬线：目击者数 / 隐蔽度 / 开夜锁 / 性格冒险率。
       aiAlien 的正面追击与 turnBack 的回头刀**共用这一份**（R14：同一条只定义一次）。 */
    /* 出刀预判（2026-11-21 用户裁定）：预测每个潜在目击者沿当前朝向移动
       discoverHorizon(1.5s) 后能否看见出刀点/出刀者。
       风险 = 1−Π(1−可见权重)（任一非队友可见 → 1）；目击者全队友 → share=1。
       blocked = risk × (1 − mateShare) > 0 —— 纯函数，无 if 分支：
       「1.5 秒内不会被发现」或「目击者确定是自己队友」才出刀。 */

    function turnBack(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(G.meet||G.over||a.doing>0||a.drag!=null||!a.moving)return false;
      if((a.stunT||0)>0)return false;   /* 被医疗无人机拉起的僵直期不能回头出手 */
      if((a._tbCD||0)>0){a._tbCD-=dt;return false;}
      const T=SKSanity.TURN;
      const F={right:[1,0],left:[-1,0],down:[0,1],up:[0,-1]}[a.dir]||[1,0];
      let v=null,best=T.reach;
      for(const h of G.agents){
        if(h===a||!h.alive||h.downed||h.detained)continue;
        const dx=h.x-a.x,dy=h.y-a.y,d=Math.hypot(dx,dy);
        if(d<0.35||d>best)continue;
        if((dx*F[0]+dy*F[1])/d>T.dot)continue;      /* 只认身后 */
        if(!losNow(a.x,a.y,h.x,h.y))continue;   /* R8.1/R8.3：回头也要 LOS，不隔墙感知 */
        best=d;v=h;
      }
      if(!v)return false;
      const face=function(){
        a.dir=Math.abs(v.x-a.x)>Math.abs(v.y-a.y)?(v.x>a.x?'right':'left'):(v.y>a.y?'down':'up');
      };
      if(a.alien){
        if(isMate(a,v.i)&&!peer.mateBetrayKillAllowed(a,v))return false;
        /* 保安扇形正对时宁可废刀也不进拘留区（与 aiAlien 同一条判据） */
        if(secbotWouldSee(a.x,a.y))return false;
        if(a.knife>0&&best<=SKTrait.C.knifeReach(a)&&losNow(a.x,a.y,v.x,v.y)&&Math.random()<T.rate*dt&&!peer.knifeBlocked(a,v)){
          a._aimAng=Math.atan2(v.y-a.y,v.x-a.x);
          face();knife(a,v);a._tbCD=T.cd;
          if(G.simMode&&G.simStats)G.simStats.turnKnife=(G.simStats.turnKnife||0)+1;
          return true;
        }
      }
      if(a.bullet>0&&best<=SKSanity.SHOT.range&&Math.random()<T.rate*dt){
        /* 人类只打"已经怀疑到敢开枪"的人；异形打任何非队友 */
        const kn=bestKnownTarget(a);
        const ok=a.alien?true:(a.suspect===v.i||(kn&&kn.i===v.i)||
          (beliefOf(a,v.i)>=SKTrait.C.shootSus(a)*SHOOT_K));
        if(ok){
          face();fireShot(a,v);a._tbCD=T.cd;
          if(G.simMode&&G.simStats)G.simStats.turnShot=(G.simStats.turnShot||0)+1;
          return true;
        }
      }
      return false;
    }
    /* 2026-11-21 用户裁定：人类 AI 也会跟踪 —— 尤其是**带子弹**的人。
       对自己不信任的人（belief 高但没到确证）保持 4~8 格尾随，像异形那样穷追不舍。
       不改任何分值：跟踪只产生一个可见事实（对方会感到"被跟着"→ E 恐慌），
       双方都能做，所以"追人"不再是阵营特征。 */

    function stalkRun(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||a.alien||!a.alive||a.downed||a.detained)return false;
      if(a._hStalkLeft>0){
        const t=G.agents[a._hStalk];
        if(!t||!t.alive||t.downed||t.detained){a._hStalkLeft=0;return false;}
        a._hStalkLeft-=dt;
        const d=Math.hypot(t.x-a.x,t.y-a.y);
        if(d>8){
          if(!a.path||!a.path.length)walkTo(a,t.x,t.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
        if(d<4){
          const ang=Math.atan2(a.y-t.y,a.x-t.x)||Math.random()*6.283;
          const bx=t.x+Math.cos(ang)*5,by=t.y+Math.sin(ang)*5;
          if(!a.path||!a.path.length)walkTo(a,bx,by);
          stepMove(a,dt,moveSpeed(a));return true;
        }
        /* 保持在 4~8 格内随行，不原地木桩站定 */
        if(!a.path||!a.path.length){
          const ang=Math.atan2(a.y-t.y,a.x-t.x)+(Math.random()-0.5)*1.2;
          const bx=t.x+Math.cos(ang)*5.5,by=t.y+Math.sin(ang)*5.5;
          if(free(bx,by))walkTo(a,bx,by);
        }
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        return true;
      }
      if(a._hStalkCD>0)a._hStalkCD-=dt;
      if(a._hStalkCD>0)return false;
      /* 2026-11-21 用户裁定：人类也会穷追不舍 —— **带子弹的人更激进**
         （有底气盯人/找机会开枪），没子弹的也会低概率起意。 */
      const armed=a.bullet>0;
      if(Math.random()>dt*(armed?0.15:0.05))return false;
      const st=bestSusTarget(a,armed?0.42:0.55);
      if(!st||st.i==null)return false;
      a._hStalk=st.i;a._hStalkLeft=(armed?10:6)+Math.random()*4;a._hStalkCD=armed?40:60;
      if(G.simStats)G.simStats.humanStalks=(G.simStats.humanStalks||0)+1;
      return false;
    }
    /* AI 走位躲避枪击范围（不透视子弹资源：只读终结者明牌 / 敌对度 / 目击开枪或拿弹药记忆 + 对方朝向） */

    function pursuitPanicShot(a,dt){ const G=getG();
      if(!G||!a||!a.alive||a.downed||a.detained||(a.stunT||0)>0||a.bullet<=0)return false;
      const ps=a._pursuit;
      if(!ps)return false;
      const SH=SKSanity.SHOT||{};
      const minS=SH.panicMinSec!=null?SH.panicMinSec:3;
      const fullS=SH.panicFullSec!=null?SH.panicFullSec:15;
      if(ps.t<minS)return false;
      const p=G.agents[ps.by];
      if(!p||!p.alive||p.downed||p.detained)return false;
      if(a.alien&&isMate(a,p.i))return false;
      const d=Math.hypot(p.x-a.x,p.y-a.y);
      if(d>(SH.range||8)||!losNow(a.x,a.y,p.x,p.y))return false;
      const ratio=Math.max(0,Math.min(1,(ps.t-minS)/Math.max(0.5,fullS-minS)));
      if(ps.t<fullS){
        if((a._panicShotCD=(a._panicShotCD||0)-dt)>0)return false;
        a._panicShotCD=SH.panicCheckCD!=null?SH.panicCheckCD:0.4;
        if(Math.random()>=Math.pow(ratio,1.6))return false;
      }
      a.path=null;a._aimAng=Math.atan2(p.y-a.y,p.x-a.x);
      if(fireShot(a,p)){
        a._pursuit=null;a._rest=0.2;
        if(G.simMode&&G.simStats)G.simStats.panicShots=(G.simStats.panicShots||0)+1;
        return true;
      }
      return false;
    }
    /* 被追逐效用评估（人类与内鬼共用）：检测视野内快速逼近的威胁者，信任分越低逃跑效用越高 */

    function gunDodgeStep(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||a.drag!=null||(a.stunT||0)>0||a.detained)return false;
      if((a._dodgeCD||0)>0)a._dodgeCD=Math.max(0,a._dodgeCD-dt);
      const sp=moveSpeed(a), step=sp*dt;
      const stepDodge=(vx,vy)=>{
        const ox=a.x, oy=a.y, nx=ox+vx*step, ny=oy+vy*step;
        if(!free(nx,ny)||doorBlockedSegment(ox,oy,nx,ny))return false;
        a.x=nx; a.y=ny; a.moving=true; a.path=null;
        a._vx=nx-ox; a._vy=ny-oy;
        a._aimAng=Math.atan2(vy,vx);
        a._stepAcc=(a._stepAcc||0)+step;
        if((a._dodgeDirT=(a._dodgeDirT||0)-dt)<=0){
          a.dir=Math.abs(vx)>Math.abs(vy)?(vx>0?'right':'left'):(vy>0?'down':'up');
          a._dodgeDirT=0.18;
        }
        return true;
      };
      if((a._dodgeT||0)>0&&a._dodgeVec){
        a._dodgeT=Math.max(0,a._dodgeT-dt);
        if(a._dodgeT<=0)a._dodgeCD=0.6;
        if(stepDodge(a._dodgeVec[0],a._dodgeVec[1]))return true;
        /* 撞墙/被门挡住：不要直接清零回走（会与 A* 来回横跳），先转入下面重选开阔方向或 A* 脱困 */
        a._dodgeT=0;
      }
      if((a._dodgeCD||0)>0)return false;
      const gThreat=peer.gunThreatFrom(a);
      const cThreat=!gThreat?peer.chaseThreat(a):null;
      const o=gThreat||(cThreat&&cThreat.u>=6.2&&cThreat.d<=4.4?cThreat.t:null);
      if(!o)return false;
      const isKnife=!gThreat;
      const dx=a.x-o.x, dy=a.y-o.y, d=Math.hypot(dx,dy)||1;
      const ax=dx/d, ay=dy/d, px=-ay, py=ax;
      const side=a._dodgeSide||1;
      const dirs=isKnife
        ?[[ax,ay,side],[ax*0.75+px*0.66,ay*0.75+py*0.66,1],[ax*0.75-px*0.66,ay*0.75-py*0.66,-1],[px,py,1],[-px,-py,-1]]
        :[[px*0.85+ax*0.52,py*0.85+ay*0.52,1],[-px*0.85+ax*0.52,-py*0.85+ay*0.52,-1],[px,py,1],[-px,-py,-1],[ax,ay,side]];
      const prevVec=a._dodgeVec;
      let bestDir=null, bestScore=-1e9, bestClear=0;
      for(const [vx,vy,sd] of dirs){
        const nx=a.x+vx*step, ny=a.y+vy*step;
        if(!free(nx,ny)||doorBlockedSegment(a.x,a.y,nx,ny))continue;
        let clear=0;
        for(const dist of [0.35,0.75,1.2,1.8,2.5]){
          const lx=a.x+vx*dist, ly=a.y+vy*dist;
          if(free(lx,ly)&&!doorBlockedSegment(a.x,a.y,lx,ly))clear++;
          else break;
        }
        const revPen=(prevVec&&(vx*prevVec[0]+vy*prevVec[1])<-0.4)?-2.2:0;
        const sc=clear*1.1+(vx*ax+vy*ay)*(isKnife?1.4:0.8)+(sd===side?0.4:0)+revPen;
        if(sc>bestScore){bestScore=sc;bestDir=[vx,vy,sd];bestClear=clear;}
      }
      /* 已被逼入死角/贴墙（前方不足 0.75 格开阔）：切 A* 跨舱逃离点并长冷却，彻底避免原地转圈 */
      if(!bestDir||bestClear<2){
        const esc=safeEscapeSpot(a,o);
        a._fleeT=Math.max(a._fleeT||0,2.4);
        a._fleeFrom=o.i;
        a._dodgeVec=null; a._dodgeT=0; a._dodgeCD=1.5;
        walkTo(a,esc[0],esc[1]);
        if(a.path&&a.path.length)stepMove(a,dt,sp);
        return true;
      }
      {
        const [vx,vy,sd]=bestDir;
        a._dodgeSide=sd; a._dodgeVec=[vx,vy]; a._dodgeT=0.48;
        if(stepDodge(vx,vy))return true;
      }
      return false;
    }

    function alienPipeMove(a,dt,tgt,td){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const burstBonus=(SKSanity.PIPE&&SKSanity.PIPE.burstReachBonus)||0;
      const minTd=(a.knife>0?Math.max(10,15-burstBonus):15);
      if(!tgt||td<=minTd||a._pipeCD>0||a.drag!=null||(G&&G.terminator)){a._pipePlan=null;return false;}
      const from=nearPipe(a);
      if(from){
        let best=null,bd=1e9;
        for(const q of M.pipes){
          if(q===from)continue;
          const d=Math.hypot(q.x-tgt.x,q.y-tgt.y);
          if(d<bd){bd=d;best=q;}
        }
        if(best&&bd<td-(4-burstBonus)){
          a.x=best.x;a.y=best.y;a.path=null;a._pipeCD=SKSanity.PIPE.cooldown;a._pipePlan=null;
          a.pipeRushT=(SKSanity.PIPE&&SKSanity.PIPE.burstDur)||0.5;
          a._pipeSeeks=(a._pipeSeeks||0)+1;
          if(G.simMode&&G.simStats)G.simStats.alienPipes++;
          G.fx.push({type:'pipefx',x:best.x,y:best.y,t:0.8,dur:0.8});
          hear(best.x,best.y,'pipe',0.9);
          logEvent('pipe',{actor:a.i,from:from.room,to:best.room,
            x:+best.x.toFixed(1),y:+best.y.toFixed(1)});
          witnessAlienAction(a,from.x,from.y,6,'pipe');
          witnessAlienAction(a,best.x,best.y,6,'pipe');
          aiHear('pipe',best.x,best.y,12,{actor:a});
          return true;
        }
      }
      if((a._pipeSeeks||0)<2){
        if(!a._pipePlan){
          let plan=null,gain=Math.max(2,5-burstBonus);
          for(const pin of M.pipes){
            let out=null,bd=1e9;
            for(const q of M.pipes){
              if(q===pin)continue;
              const d=Math.hypot(q.x-tgt.x,q.y-tgt.y);
              if(d<bd){bd=d;out=q;}
            }
            if(!out)continue;
            const g=td-(Math.hypot(pin.x-a.x,pin.y-a.y)+bd);
            if(g>gain){gain=g;plan={in:pin,out};}
          }
          if(plan&&G.simMode&&G.simStats)G.simStats.alienPipePlans++;
          a._pipePlan=plan;
        }
        if(a._pipePlan){
          const pin=a._pipePlan.in;
          if(Math.hypot(a.x-pin.x,a.y-pin.y)<1.2){
            const out=a._pipePlan.out;
            a.x=out.x;a.y=out.y;a.path=null;a._pipeCD=SKSanity.PIPE.cooldown;a._pipePlan=null;
            a.pipeRushT=(SKSanity.PIPE&&SKSanity.PIPE.burstDur)||0.5;
            a._pipeSeeks=(a._pipeSeeks||0)+1;
            if(G.simMode&&G.simStats)G.simStats.alienPipes++;
            G.fx.push({type:'pipefx',x:out.x,y:out.y,t:0.8,dur:0.8});
            hear(out.x,out.y,'pipe',0.9);
            logEvent('pipe',{actor:a.i,from:pin.room,to:out.room,
              x:+out.x.toFixed(1),y:+out.y.toFixed(1)});
            witnessAlienAction(a,pin.x,pin.y,6,'pipe');
            witnessAlienAction(a,out.x,out.y,6,'pipe');
            aiHear('pipe',out.x,out.y,12,{actor:a});
            return true;
          }
          if(!a.path||!a.path.length)walkTo(a,pin.x,pin.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      return false;
    }

    return {
      aiIdleRoam,
      repathToTarget,
      safeEscapeSpot,
      dodgeOrFlee,
      fleeTask,
      turnBack,
      stalkRun,
      pursuitPanicShot,
      gunDodgeStep,
      alienPipeMove
    };
  }

  global.SKBaseMove = { create };
})(typeof window !== 'undefined' ? window : globalThis);

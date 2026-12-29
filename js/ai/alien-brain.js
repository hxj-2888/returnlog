/* =============================================================
 * SKAlienBrain · AI 内鬼专属大脑
 * 职责：伪装 / 效用表 / 埋伏 / 协同拉队友 / 控灯猎杀主循环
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

    function mateBetrayKillAllowed(a,t){
      const G=getG();
      if(!a||!t||!a.alien||!isMate(a,t.i)||!a.mind)return false;
      const e=(a.mind.E&&a.mind.E[t.i])||0;
      const bet=(a.mind.mateBetrayed&&a.mind.mateBetrayed[t.i])||0;
      if(e>-35&&bet<=0)return false;
      if(!a._mateBetrayRoll)a._mateBetrayRoll={};
      const key=(G?G.night:0)+':'+t.i;
      if(a._mateBetrayRoll[key]==null){
        const cap=Math.min(0.15,(SKSanity.MISLEAD&&SKSanity.MISLEAD.mateBetrayCap)!=null?SKSanity.MISLEAD.mateBetrayCap:0.15);
        a._mateBetrayRoll[key]=Math.random()<cap;
      }
      return a._mateBetrayRoll[key];
    }

    const grudgeOf=(a,i)=>((a&&a.mind&&a.mind.grudge&&a.mind.grudge[i])||0);
    /* 房间语义标签解析（优先 SKMaps.roomByTag，兼容多地图并保留 Map 1 原 id 回退） */
    const _roomIdByTag = (tag, fallback) => {
      const r = (global.SKMaps && typeof global.SKMaps.roomByTag === 'function') ? global.SKMaps.roomByTag(tag) : null;
      return (r && r.id) ? r.id : (fallback || tag);
    };
    const _isBridgeRoom = (rid) => rid === _roomIdByTag('bridge', 'bridge');
    /* 四级掩体弹道遮挡校验与母底上下文（防隔防弹玻璃/高掩体空射，支持 low/knee 半身架枪） */
    const _coverCtx = { M, free, losNow, stepMove, moveSpeed };
    const _shotBlocked = (x0, y0, x1, y1) => {
      if (global.SKBotBase && typeof global.SKBotBase.coverBlocksSeg === 'function') {
        return global.SKBotBase.coverBlocksSeg(x0, y0, x1, y1, null, M);
      }
      return !!(peer.shotLineBlocked && peer.shotLineBlocked(x0, y0, x1, y1));
    };
    /* 最近的可救目标：只认视线内的濒死者，避免 AI 隔墙“知道”谁倒了 */

    function reportAlibiSpot(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const cands=[];
      for(const r of M.rooms){
        if(_isBridgeRoom(r.id))continue;
        const c=nearestFree(r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2);
        const d=Math.hypot(c[0]-a.x,c[1]-a.y);
        if(d>6&&d<24)cands.push(r);
      }
      if(!cands.length)return null;
      return randIn(cands[Math.floor(Math.random()*cands.length)]);
    }
    /* 异形的"伪装/补给"支持：拿申请单、换子弹、翻尸、偶尔做任务换弹。
       伪装（假装维修/假装做任务/当众合闸）2026-11-03 起**全部进 alienPlan 效用表**，
       不再挂在这里的 if 硬排里 —— 见下面的 alienAudienceInfo / disguiseSpotFor。 */
    /* 观众表（2026-11-03）：附近能当"观众"的非队友活人 + 按人加权。
       旧版把每个观众都当 1 分（等于"演给谁都一样"），而且收益按人数、风险也按人数，
       两个公式量的是同一件事、互相打架。现在：
         · 权重看"这个人对我有多少怀疑"（susOf 夜间口径：跨夜存量 ×0.7）与
           "他说话有没有人听"（soc 轴 / 本局领袖）；
         · idle 单独数"闲着看我的人"，那是**被识破**的风险，不是收益。
       返回 {n 人数, weight 加权观众数, idle 闲着的人数, sus/inf 命中人数}。 */

    function alienAudienceInfo(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const D=SKSanity.DISGUISE;
      let n=0,weight=0,idle=0,sus=0,inf=0;
      for(const w of G.agents){
        if(w===a||!w.alive||w.downed||w.detained||isMate(a,w.i))continue;
        /* A 批（2026-11-05）：做小游戏的人看不见，不算观众、也不算"闲着看我" */
        if(attention(w)!=='online')continue;
        /* 关键是"**他看得见我**"，不是"我看得见他"：信誉兑现走的是目击者的视野
           （credBroadcast 用 aiCanSee(w,x,y)），两处口径必须一致 ——
           否则异形会为一个根本没看见它的人白站 8 秒，而它自己看得见对方。
           2026-11-18：删掉原来那句 `d>=audienceR(8 格)` 的硬截断（R5.3）——
           站在亮会议室另一头（整间可见）的人明明看得见这场演出，却被 8 格砍掉，
           于是异形以为"没观众"而不敢演，或者反过来为看不见它的人演。 */
        if(!aiCanSee(w,a.x,a.y))continue;
        n++;
        let v=1;
        /* 读心清零（2026-11-05）：不再读 w 的 sus / 性格轴。
           改用「a 自己估的 w 对我的怀疑」与「公开影响力（谁的话有人跟）」。 */
        if(audSusEstimate(a,w).score>=D.susMin){v+=D.audSus;sus++;}
        if(G.leader===w.i||publicInfluence(w)>=0.34){v+=D.audInf;inf++;}
        if(!(w.doing>0))idle++;
        weight+=v;
      }
      return {n,weight,idle,sus,inf};
    }
    /* 常客偏好（2026-11-03）：洗白的兑现要求**同一个人反复看见**，所以演出地点要挑
       "我今晚见过人的舱室"，而不是"离我最近的点"。用的全是已经记着的事实
       （`mind.mem` 里的 `saw_agent` 位置时间线），不新增任何数值。 */

    function audienceHotRooms(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const hot={};
      const mem=(a&&a.mind&&a.mind.mem)||[];
      for(const e of mem){
        if(!e||e.kind!=='saw_agent'||e.night!==G.night)continue;
        if(!e.room||e.room==='corridor'||e.room==='unknown')continue;
        hot[e.room]=(hot[e.room]||0)+1;
      }
      return hot;
    }
    /* 演出 / 善行候选（2026-11-03 重做）：一次返回**全部**候选，由 alienPlan 逐个算分取最优。
       按 LENS 的"像人程度"排优先级 —— 真做的事比演的事值钱，但代价也真：
         ① realFix     真把一处故障修好（lr 10）：人类少扣 5 分，异形做这事是真亏
                        ⇒ 只在**没有刀**、每夜一次、且不是自己刚炸的那一处时考虑；
         ② realRevive  真救一个倒地的**非队友**（lr 6）：要消耗一个医疗包；
         ③ breakerOn    当众合闸（lr 3，吃 risk.breakerLoss）；
         ④ fake         假装修理（lr 1.2）；
         ⑤ fakeTask     假装做任务（lr 1.2）。
       同类候选内部先挑"今晚见过人的舱室"（常客），再挑"没人做过的点"，最后才比距离。 */
    /* 2026-11-21 用户第三批裁定：CRED 移除后，演出收益读 **WITNESS 表表面分**
       （观众看到的动作值多少分）；被看穿（fake 广播）才是 −25 的暴露面。
       valueMul = 表面分 / 15（WITNESS.taskDoing 基准）。 */

    function disguiseOptions(a,aud){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const D=SKSanity.DISGUISE, out=[], now=(G.playT||0), hot=audienceHotRooms(a);
      const multi=!!aud&&aud.n>=D.multiAudience;
      const WIT=SKSanity.WITNESS, base=WIT.taskDoing;
      const push=(o)=>{
        const ck=o.kind==='realFix'?'fixDone':(o.kind==='realRevive'?'revive':
          (o.kind==='realTask'?'taskDone':(o.kind==='breakerOn'?'breakerOn':null)));
        o.credKey=ck||null;
        o.valueMul=ck&&WIT[ck]!=null?WIT[ck]/base:(o.kind==='fakeTask'?0.55:1);
        o.hot=hot[o.room]||0;
        out.push(o);
      };
      /* ① 真修故障：走与玩家、AI 人类同一条 startFix / finishFix 入口 */
      if(a.knife<=0&&a._realFixN!==G.night){
        const fd=G.dmg.find(d=>d.by!==a.i&&Math.hypot(d.x-a.x,d.y-a.y)<D.fakeRepairR);
        if(fd){
          const f=nearestFree(fd.x,fd.y);
          push({kind:'realFix',x:f[0],y:f[1],dur:FIX_TIME,pt:null,real:true,
            key:'realfix:'+fd.room,dist:Math.hypot(f[0]-a.x,f[1]-a.y),
            room:fd.room,fault:fd});
        }
      }
      /* ② 真救非队友：走现成 _doing='revive'（finishDoing 里扣医疗包并广播 cred） */
      if(a.medkit>0&&a._realReviveN!==G.night){
        let v=null,bd=10;
        for(const w of G.agents){
          if(w===a||!w.alive||!w.downed||isMate(a,w.i)||grudgeOf(a,w.i)>0.2)continue;
          const d=Math.hypot(w.x-a.x,w.y-a.y);
          if(d<bd&&aiCanSee(a,w.x,w.y,10)){bd=d;v=w;}
        }
        if(v){
          const f=nearestFree(v.x,v.y);
          push({kind:'realRevive',x:f[0],y:f[1],dur:5,pt:null,real:true,
            key:'revive:'+v.i,dist:Math.hypot(f[0]-a.x,f[1]-a.y),
            room:roomIdAt(v.x,v.y),subj:v.i});
        }
      }
      /* ②b 真做普通任务：走与人类相同的 startTask 入口（加维修进度 + 拿 taskDone 信任 + 攒申请单）；
         维修进度条快拉满（距 WIN.pts ≤ realTaskStopLeft）时禁用，不强制卡死。 */
      if((G.prog||0)<SKSanity.WIN.pts-(D.realTaskStopLeft||6)){
        let rBest=null,rDist=D.spotR,rHot=null,rHotD=D.spotR;
        for(let i=0;i<M.points.length;i++){
          const p=M.points[i];
          if(G.roomOut&&G.roomOut[p.room]>0)continue;
          const doneAt=G.pointDone&&G.pointDone[i];
          if(doneAt!=null&&now-doneAt<D.doneWindow)continue;
          const f=nearestFree(p.x,p.y);
          const dd=Math.hypot(f[0]-a.x,f[1]-a.y);
          if(dd>D.spotR)continue;
          if(!rBest||dd<rDist){rBest={i,f,dd,room:p.room,dur:p.dur||D.dur.fakeTask[0]};rDist=dd;}
          if((hot[p.room]||0)>0&&(!rHot||dd<rHotD)){rHot={i,f,dd,room:p.room,dur:p.dur||D.dur.fakeTask[0]};rHotD=dd;}
        }
        const rPick=rHot||rBest;
        if(rPick)push({kind:'realTask',x:rPick.f[0],y:rPick.f[1],dur:rPick.dur,pt:rPick.i,
          real:true,key:'realtask:'+rPick.i,done:false,dist:rPick.dd,room:rPick.room});
      }
      /* 与假动作同闸：只有 cooldown + 分数门槛，不设"每夜一次"。 */
      if(G.lightState===2){
        const br=M.facility.find(f=>f.kind==='breaker');
        if(br){
          const f=nearestFree(br.x,br.y),dd=Math.hypot(f[0]-a.x,f[1]-a.y);
          if(dd<=D.spotR)
            push({kind:'breakerOn',x:f[0],y:f[1],dur:breakerOnTime(),pt:null,
              key:'breaker',done:false,dist:dd,room:roomIdAt(br.x,br.y)});
        }
      }
      /* ④ 假装修理：就近有故障就在旁边"帮忙"（不修好、不加进度）。
         多人在场不演：要么不演，要么走真修（见 ① realFix）。 */
      const fd=!multi&&G.dmg.find(d=>Math.hypot(d.x-a.x,d.y-a.y)<D.fakeRepairR);
      if(fd){
        const f=nearestFree(fd.x,fd.y);
        push({kind:'fake',x:f[0],y:f[1],
          dur:D.dur.fake[0]+Math.random()*D.dur.fake[1],pt:null,
          key:'fix:'+fd.room,done:false,dist:Math.hypot(f[0]-a.x,f[1]-a.y),
          room:fd.room});
      }
      /* ⑤ 假装做任务：常客舱室 > 没人做过的点 > 距离。
         多人在场不演（用户 2026-11-06）：要么不假装，要么直接把任务做完。 */
      let bestAny=null,bd=D.spotR,fresh=null,frd=D.spotR,hotFresh=null,hfd=D.spotR;
      if(!multi)for(let i=0;i<M.points.length;i++){
        const p=M.points[i];
        const f=nearestFree(p.x,p.y);
        const dd=Math.hypot(f[0]-a.x,f[1]-a.y);
        if(dd>D.spotR)continue;
        const doneAt=G.pointDone&&G.pointDone[i];
        const done=doneAt!=null&&now-doneAt<D.doneWindow;
        if(!done){
          if(!fresh||dd<frd){fresh={i,f,dd,room:p.room};frd=dd;}
          if((hot[p.room]||0)>0&&(!hotFresh||dd<hfd)){hotFresh={i,f,dd,room:p.room};hfd=dd;}
        }
        if(!bestAny||dd<bd){bestAny={i,f,dd,room:p.room};bd=dd;}
      }
      const pick5=hotFresh||fresh||bestAny;
      if(pick5)push({kind:'fakeTask',x:pick5.f[0],y:pick5.f[1],
        /* 与人类 AI 任务时长持平 */
        dur:D.dur.fakeTask[0]+Math.random()*D.dur.fakeTask[1],pt:pick5.i,
        key:'pt:'+pick5.i,done:!(hotFresh||fresh),dist:pick5.dd,room:pick5.room});
      /* 常客排前：同分里今晚见过人的舱室优先；打平再按 LENS.lr 排序（只定先后，不进权重） */
      const LENS=SKSanity.LENS;
      out.sort((x,y)=>{
        const hot=(y.hot||0)-(x.hot||0); if(hot)return hot;
        const lx=LENS.lr(x.credKey), ly=LENS.lr(y.credKey);
        if(!Number.isFinite(lx)||!Number.isFinite(ly)||lx===ly)return 0;
        return ly-lx;
      });
      return out;
    }
    /* 把"这一下会不会被识破 / 会不会真亏"翻译成 SKSanity.disguiseRisk 的输入 */

    function disguiseRiskParts(a,aud,spot){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const D=SKSanity.DISGUISE, now=(G.playT||0);
      const rep=a._lastFake&&a._lastFake.key===spot.key&&now-(a._lastFake.t||0)<D.repeatWindow;
      return {
        redHot:(a.redT||0)>0,
        donePoint:!!spot.done,
        repeatSpot:!!rep,
        breakerLoss:spot.kind==='breakerOn',
        /* 真修 / 真救的战略损失与合闸同量纲：不是"被识破"，是"真帮了对手" */
        realCost:!!spot.real,
        idle:aud.idle,
        audience:aud.n,
        dark:!litZoneAt(a.x,a.y),
      };
    }
    /* ---- 异形行为效用表（2026-11-01）----
       取消「拉闸手 / 破坏手」的专属角色：每只异形都能拉闸、都能破坏，
       具体做哪个由量化收益决定，不再由 if 顺序硬排、也不再被"5 格内有活人"卡死。
       分数口径（初步量化表，后续按数据调）：
         breaker  = 断电价值(8) × 剩余夜比例 − 拉闸站桩秒×1.5 − 路程秒
         sabotage = 牵制价值(8) × 剩余夜比例 − 路程秒 − 下手 1 秒
                    （破坏的真实价值是"把 2 名人类 + 幽灵钉在修复上"，不只是 -5 期望）
         chase    = 贴脸 12 / 近距 6 / 远距 2（出刀机会的价值）
       夜初 left≈1 时跑图类行为普遍压过追人（先牵制），夜末 left≈0.3 时只有
       顺路的才做（先杀人）——量化表自然给出"先破坏牵制、再收头"的节奏。
       打分每 0.5 秒缓存一次（_planT），避免每帧全房间扫。 */

    function alienPlan(a,td){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      /* 当众合闸一旦掷中，就锁一小段时间，避免 0.5 秒后的重算把演出覆盖掉
         （实测：计划选中 7.2% 的局，真正完成只有 1.1%）。贴脸有猎物时立即解锁。 */
      if(a._breakerGoal){
        const bg=a._breakerGoal;
        const closeKill=a.knife>0&&a.target&&a.target.alive&&!a.target.downed&&td<5;
        if(G.lightState===2&&(G.playT||0)<(bg.until||0)&&!closeKill)return bg;
        a._breakerGoal=null;
      }
      const left=Math.max(0.25,Math.min(1,(G.t||0)/NIGHT));
      const walk=d=>d/Math.max(1,moveSpeed(a));
      const br=M.facility.find(f=>f.kind==='breaker');
      let scBr=-1;
      if(br&&G.lightState!==2&&!a.sabUsed&&a._breakerSkip!==G.night){
        scBr=SKTeam.BREAKER_VALUE*left-breakerOffTime()*1.5-walk(Math.hypot(br.x-a.x,br.y-a.y));
      }
      let scSb=-1,sbRoom=null,sbSealPrey=null;
      const SB=SKSanity.SABOTAGE||{};
      const sealPrey=(a.knife>0&&knifeLockLeft()<=0&&!G.terminator&&a.target&&a.target.alive&&!a.target.downed&&
        (!isMate(a,a.target.i)||mateBetrayKillAllowed(a,a.target)))?a.target:null;
      const sealPreyRoom=sealPrey?roomIdAt(sealPrey.x,sealPrey.y):null;
      if(!a.sabUsed){
        for(const r of M.rooms){
          if(_isBridgeRoom(r.id)||!sabRoomOk(r.id))continue;
          /* 刚因为"有人看着"放弃过的舱室，8 秒内不再选 —— 否则每 0.5 秒重算
             又选回同一间，内鬼会在门口反复横跳 */
          if(a._sabSkipRoom===r.id&&evNow()<a._sabSkipUntil)continue;
          const sp=sabSpot(r.id); if(!sp)continue;
          let s=SKTeam.SABOTAGE_VALUE*left-walk(Math.hypot(sp.x-a.x,sp.y-a.y))-1;
          /* 配电室里还没断电时，拆「电路维修点」意义不大 —— 先拉闸，拆设备放到断电之后 */
          if(r.id===_roomIdByTag('power','power')&&G.lightState!==2)s-=4;
          /* 进阶策略「封舱猎杀」：目标在该舱室且附近非队友目击者极少时，先破坏封门熄灯再出刀 */
          let spPrey=null;
          if(sealPrey&&sealPreyRoom===r.id&&Math.hypot(sealPrey.x-a.x,sealPrey.y-a.y)<=(SB.sealKillRange||10)){
            const others=G.agents.filter(w=>w.alive&&!w.downed&&w!==a&&w!==sealPrey&&!isMate(a,w.i)&&roomIdAt(w.x,w.y)===r.id).length;
            if(others<=(SB.sealKillMaxWatchers!=null?SB.sealKillMaxWatchers:1)){
              s+=(SB.sealKillBonus||6.5);
              spPrey=sealPrey.i;
            }
          }
          if(s>scSb){scSb=s;sbRoom=r.id;sbSealPrey=spPrey;}
        }
      }
      /* 拆机器人也进效用表（2026-12-16）：有刀可用刀砍，没刀时也可用破坏停摆机器人（消耗 sabUsed、不红身、不触发断电） */
      let scBot=-1,botKind=null;
      if((a._botCD||0)<=0&&(a.knife>0||(!a.sabUsed&&!G.terminator))){
        const sec=q=>{if(G.secbotDead)return null;const p2=botPos('secbot');
          return p2&&secbotRaidOk(a,p2)?p2:null;};
        const med=()=>{if(G.medbotDead)return null;return botPos('medbot');};
        const q1=sec(),q2=med();
        if(q1){const s=SKTeam.BOT_SEC_VALUE*left-walk(Math.hypot(q1.x-a.x,q1.y-a.y));
          if(s>scBot){scBot=s;botKind='secbot';}}
        if(q2){const s=SKTeam.BOT_MED_VALUE*left-walk(Math.hypot(q2.x-a.x,q2.y-a.y));
          if(s>scBot){scBot=s;botKind='medbot';}}
      }
      /* 方案 A：入夜前 20s 提高贴脸追击权重，安全条件下更果断出第一刀 */
      const K=SKSanity.KNIFE;
      const inRushWin=(NIGHT-G.t)<=(K.rushWinSec||0);
      const chaseBase=(a.knife>0&&knifeLockLeft()<=0)?
        (td<SKTrait.C.knifeReach(a)?12:(td<5?9:2)):0;
      const chase=((chaseBase>0&&inRushWin&&td<5)?(chaseBase+(K.rushChaseAdd||2.5)):chaseBase)
        +(chaseBase>0&&a.pipeRushT>0?((SKSanity.PIPE&&SKSanity.PIPE.burstChaseAdd)||1.5):0);
      /* ---- 伪装进效用表（2026-11-03）----
         旧版伪装挂在 alienSupport 里的一个硬前置：
           if(!a._supportGoal && (a.knife<=0 || close>8) && !(a._fakeCD>0))
         而 close 与 aud 数的是同一批人，close>8 时 aud 恒为 0 —— 括号那半边是死代码，
         伪装实际只剩"刀用完 + 8 格内有人"一条缝（fakeTasks 1.06 次/只/整局）。
         现在改成和 chase / breaker / sabotage 同台比分：
           scDis = DISGUISE.planValue × disguiseScore − 走到演出点的秒数
         三种演出（假装维修 / 假装做任务 / 当众合闸）都由 disguiseSpotFor 选点、
         由同一份收益-风险分决定，散在 if 硬排里的掷骰全部取消。
         每夜 1 次的硬上限也一并去掉 —— 只留 cooldown（真人不会连着演，
         但一晚上演两次很正常：一次给怀疑我的人看，一次给新来的人看）。
         演分带着 aud/risk/sc 一起返回，门禁与复盘要用它们做方向断言。 */
      let scDis=-1, disPlan=null, brPlan=null;
      const DG=SKSanity.DISGUISE;
      /* 贴脸能杀的时候不演（2026-11-03 修）：伪装进了同一张表之后，
         加权观众 + valueMul 会把分数抬到压过 chase(12)，异形于是放着人不杀去站桩 ——
         这不是数值问题，是**次序**问题：与 alienSupport 开头那条"贴脸有人可杀时先处理人"
         同一条规则（同一个 5 格），这里只是把它也应用到新入口上。
         a.drag==null：拖着尸体时唯一的任务是藏好它，不能被"演一下"打断
         （与 alienSupport 开头 `a.drag!=null return false` 同一条口径）。 */
      const killWindow=a.knife>0&&knifeLockLeft()<=0&&td<5;
      if(!killWindow&&!a._noFake&&(a._fakeCD||0)<=0&&!a._supportGoal&&a.drag==null){
        const aud=alienAudienceInfo(a);
        if(aud.n>0){
          /* 逐个候选算分（2026-11-03）：真修 / 真救 / 合闸 / 假装修 / 假装做任务
             全在同一张表里比，值不值由 LENS 推出来的 valueMul 与各自的代价决定。 */
          for(const spot of disguiseOptions(a,aud)){
            const risk=SKSanity.disguiseRisk(disguiseRiskParts(a,aud,spot));
            const sc=SKSanity.disguiseScore({audience:aud.weight,duration:spot.dur,
              risk:risk,valueMul:spot.valueMul});
            const effDist=(()=>{
              if((a._pipeCD||0)>0||(G&&G.terminator)||!M.pipes||M.pipes.length<2)return spot.dist;
              let bestP=spot.dist;
              for(const pin of M.pipes){
                const dIn=Math.hypot(pin.x-a.x,pin.y-a.y);
                if(dIn>4.5)continue;
                for(const pout of M.pipes){
                  if(pout===pin)continue;
                  const dp=dIn+Math.hypot(spot.x-pout.x,spot.y-pout.y)-(SKSanity.PIPE.burstReachBonus||0);
                  if(dp<bestP)bestP=dp;
                }
              }
              return bestP;
            })();
            const pipeBonus=effDist<spot.dist-2?((SKSanity.PIPE&&SKSanity.PIPE.taskPipeBonus)||0):0;
            const s=DG.planValue*sc+pipeBonus-walk(Math.max(0,effDist));
            /* 小概率通道要能拿到"分数不够"的合闸候选，所以先存一份再走门槛。
               其余候选仍然只在 sc >= minScore 且 s > 0 时进入正常比分。 */
            if(spot.kind==='breakerOn'&&brPlan==null){
              brPlan={id:'disguise',kind:'breakerOn',x:spot.x,y:spot.y,dur:spot.dur,
                pt:spot.pt,key:spot.key,room:spot.room,real:false,score:s,forced:true,
                aud:aud.n,audW:+aud.weight.toFixed(3),idle:aud.idle,
                susAud:aud.sus,infAud:aud.inf,risk:+risk.toFixed(3),sc:+sc.toFixed(3)};
            }
            if(sc<DG.minScore)continue;
            if(s<=0)continue;
            if(s>scDis){
              scDis=s;
              disPlan={id:'disguise',kind:spot.kind,x:spot.x,y:spot.y,dur:spot.dur,
                pt:spot.pt,key:spot.key,room:spot.room,fault:spot.fault,subj:spot.subj,
                real:!!spot.real,score:s,
                aud:aud.n,audW:+aud.weight.toFixed(3),idle:aud.idle,
                susAud:aud.sus,infAud:aud.inf,risk:+risk.toFixed(3),sc:+sc.toFixed(3)};
            }
          }
        }
      }
      const best=Math.max(scBr,scSb,scBot,chase,scDis);
      /* 当众合闸的小概率通道（2026-11-06）：每只异形每夜只掷一次，
         只有断电、有观众、闸可达、且当前没有更值的主动计划时才触发。
         它是一次真合闸（灯会亮、吃 breakerLoss），不是免费 +cred。 */
      if(brPlan&&a._breakerRollN!==G.night){
        a._breakerRollN=G.night;
        a._breakerRoll=Math.random()<DG.breakerChance;
        if(G.simMode&&G.simStats)G.simStats.fakeBreakerRolls=(G.simStats.fakeBreakerRolls||0)+1;
      }
      /* 没有强计划时才允许被小概率通道覆盖：chase 在非贴脸时只有 2/0，
         如果还卡死在 best<=chase，破坏/拉闸/拆机器人任何正分都会把骰子作废，
         实测 57% 的局掷了骰、只有 0.5% 的局真的选中。这里给到 6 分以内。 */
      if(brPlan&&a._breakerRoll&&!killWindow&&best<=Math.max(chase,6)){
        a._breakerRoll=false;
        brPlan.until=(G.playT||0)+25;
        a._breakerGoal=brPlan;
        if(G.simMode&&G.simStats)G.simStats.fakeBreakerPlans=(G.simStats.fakeBreakerPlans||0)+1;
        return brPlan;
      }
      if(disPlan&&best===scDis)return disPlan;
      if(best<=chase)return{id:'chase',room:null,score:chase};
      if(best===scBot)return{id:'bot',kind:botKind,score:scBot};
      if(best===scBr)return{id:'breaker',room:null,score:scBr};
      return{id:'sabotage',room:sbRoom,score:scSb,sealPrey:sbSealPrey};
    }

    function alienSupport(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!a.alien||a.doing>0||a.drag!=null)return false;
      /* 贴脸有人可杀先处理人；距离读最后目击快照，不读实时坐标（R11.1） */
      const tp=a._tgtPos||a.target;
      if(a.knife>0&&a.target&&a.target.alive&&!a.target.downed&&tp&&
        Math.hypot(tp.x-a.x,tp.y-a.y)<5)return false;
      /* 自己刀倒的人如果已经失血死亡，记得回去收走物资 / 藏尸（不是杀完就永远不管） */
      if(a._killBody!=null&&evNow()-(a._killAt||0)<45){
        const kv=G.agents[a._killBody];
        const kp=kv?bodyPos(kv):null;
        if(kp&&!kv.alive&&kv.draggedBy==null&&aiWantsLoot(a,kv)){
          const d=Math.hypot(kp[0]-a.x,kp[1]-a.y);
          const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
      if(d<sr){
            a.path=null;a.moving=false;
            a.doing=SKSanity.LOOT.aiSearchTime;a._dur=SKSanity.LOOT.aiSearchTime;a._doing='search';a._sv=kv.i;
            return true;
          }
          if(!a.path||!a.path.length)walkTo(a,kp[0],kp[1]);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      /* 已锁定的真做任务目标：持续走过去，到了就站桩。
         （伪装不再走这条路 —— 2026-11-03 起假装维修/假装做任务/当众合闸
           统一在 alienPlan 效用表里比分，见 disguiseSpotFor。） */
      if(a._supportGoal){
        const g=a._supportGoal;
        if(g.kind!=='task'||a._alienTaskN===G.night)a._supportGoal=null;
        else{
          if(Math.hypot(g.x-a.x,g.y-a.y)<2.0){
            a._supportGoal=null;a.path=null;a.moving=false;
            a._alienTaskN=G.night;a._alienTaskTotal=(a._alienTaskTotal||0)+1;
            a.doing=g.dur;a._dur=g.dur;
            a._doing='task';a._taskPt=g.pt;
            return true;
          }
          if(!a.path||!a.path.length)walkTo(a,g.x,g.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      /* 有申请单先回圆桌领取（站桩 SUPPLY_QUAL_TIME 秒，满 2 张上限时先用再领） */
      if(a.qualPending>0&&(a.qual||0)<2){
        const qd=roundTableClaimSpot();
        if(qd){
          if(Math.hypot(qd.x-a.x,qd.y-a.y)<1.8){
            a.path=null;a.moving=false;
            a.doing=SUPPLY_QUAL_TIME;a._dur=SUPPLY_QUAL_TIME;a._doing='qual';return true;
          }
          if(!a.path||!a.path.length)walkTo(a,qd.x,qd.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      /* 有申请单且缺物资 → 按 SKSanity.SUPPLY 效用权重去补给点（尊重冷却） */
      const needAlien=a.qual>0?supplyTargetFor(a):null;
      if(needAlien){
        const sp=supplyPoints().find(q=>q.item===needAlien);
        if(sp){
          if(Math.hypot(sp.x-a.x,sp.y-a.y)<1.7){
            a.path=null;a.moving=false;
            if(needAlien==='ammo'){a.doing=SUPPLY_AMMO_TIME;a._dur=SUPPLY_AMMO_TIME;a._doing='ammo';}
            else{a.doing=SUPPLY_MED_TIME;a._dur=SUPPLY_MED_TIME;a._doing='med';}
            return true;
          }
          if(!a.path||!a.path.length)walkTo(a,sp.x,sp.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      /* 翻尸体拿子弹/医疗包/申请单 */
      if(peer.lootRun(a,dt))return true;
      /* 伪装不在这里（2026-11-03 移走）：原两段硬排 if（close>8 与 8 格观众数恒互斥）
         和当众合闸每秒掷骰，现统一进 alienPlan 效用表按
         planValue×disguiseScore−路程秒 比分，风险走 SKSanity.disguiseRisk。 */
      /* 真做任务只为换申请单，是少数策略：每只异形整局最多 1 次；
         人类进度接近 WIN_PTS 时不做，避免替人类完成维修胜利。 */
      if(!a._supportGoal&&a.knife<=0&&a.bullet<1&&a.qual<1&&
        (a._alienTaskTotal||0)<5&&G.prog<38&&a._alienTaskN!==G.night&&
        Math.random()<dt*0.02){
        const p=M.points[a.tasks[a.tIdx]];
        if(p){a._supportGoal={kind:'task',x:p.x,y:p.y,dur:p.dur,pt:a.tasks[a.tIdx]};return true;}
      }
      return false;
    }

    function ambushSpotFor(rid,sp){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const r=M.rooms.find(q=>q.id===rid);
      if(!r||!sp)return null;
      const AB=SKSanity.AMBUSH||{minR:2.8,maxR:5.5};
      let best=null,bs=-1e9;
      for(let k=0;k<18;k++){
        const p=randIn(r);
        if(!free(p[0],p[1]))continue;
        const d=Math.hypot(p[0]-sp.x,p[1]-sp.y);
        if(d<AB.minR||d>AB.maxR)continue;
        const sc=-peer.exposureAt(null,p[0],p[1])*2+(d-AB.minR)*0.2;
        if(sc>bs){bs=sc;best=[p[0],p[1]];}
      }
      return best;
    }

    function alienMateRevive(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!a.alien||a.doing>0)return false;
      /* 若正在拖着已知濒死队友前往医疗间：送达后放下交给医疗机器人 */
      /* 发现高敌对单位正在自救且周围安全 → 主动拖拽打断其自救 */
      if(a.drag==null&&peer.interruptHostileSelfRevive(a,dt))return true;
      if(a.drag!=null&&a._dragHostile!=null&&a.drag===a._dragHostile){
        const v=G.agents[a.drag];
        a._dragHostileT=(a._dragHostileT||0)-dt;
        const seen=peer.watchersAt(a,a.x,a.y,6.5).filter(w=>!isMate(a,w.i));
        if(!v||!v.alive||!v.downed||a._dragHostileT<=0||(seen.length&&a._dragHostileT<=(SKSanity.SUPPLY.interruptDragT||3)-0.6)){
          if(v){a._interruptCD=a._interruptCD||{};a._interruptCD[v.i]=evNow()+4.5;}
          peer.releaseDragBy(a,true);return false;
        }
        if(!a.path||!a.path.length){
          const spot=peer.hideSpotFor(roomIdAt(a.x,a.y));
          if(spot)walkTo(a,spot[0],spot[1]);
        }
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        return true;
      }
      if(a.drag!=null){
        const dv=G.agents[a.drag];
        if(dv&&dv.alive&&dv.downed&&isMate(a,dv.i)){
          if(!peer.medbotUsable()){peer.releaseDragBy(a,true);return false;}
          const m=peer.medDropSpot();
          if(peer.nearMedBot(dv)||Math.hypot(a.x-m[0],a.y-m[1])<1.4){
            peer.releaseDragBy(a,true);return true;
          }
          if(!a.path||!a.path.length){const c0=a._pathCD||0;walkTo(a,m[0],m[1]);if(!a.path&&(a._pathCD||0)>c0){peer.releaseDragBy(a,true);return false;}}
          stepMove(a,dt,moveSpeed(a));return true;
        }
        return false;
      }
      /* 1. 有医疗包：优先直接施救视野内的已知濒死队友 */
      if(a.medkit>=1){
        let v=null,bd=8;
        for(const w of G.agents){
          if(w===a||!w.alive||!w.downed||!isMate(a,w.i)||grudgeOf(a,w.i)>0.25||mateBetrayKillAllowed(a,w))continue;
          const d=Math.hypot(w.x-a.x,w.y-a.y);
          if(d<bd&&aiCanSee(a,w.x,w.y,8)){bd=d;v=w;}
        }
        if(v){
          if(bd<1.7){
            a.path=null;a.moving=false;
            a.doing=SKSanity.STAND.revive;a._dur=SKSanity.STAND.revive;a._doing='revive';a._rv=v;return true;
          }
          if(!a.path||!a.path.length)walkTo(a,v.x,v.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      /* 2. 没医疗包但医疗机器人可用：把已知濒死队友拖进医疗间救治 */
      if(peer.medbotUsable()){
        let v=null,bd=10;
        for(const w of G.agents){
          if(w===a||!w.alive||!w.downed||w.draggedBy!=null||!isMate(a,w.i)||grudgeOf(a,w.i)>0.25||mateBetrayKillAllowed(a,w)||peer.inMedRoom(w.x,w.y))continue;
          const d=Math.hypot(w.x-a.x,w.y-a.y);
          if(d<bd&&aiCanSee(a,w.x,w.y,10)){bd=d;v=w;}
        }
        if(v){
          if(bd<1.9){
            peer.startDrag(a,v);
            const m=peer.medDropSpot();
            if(!a.path||!a.path.length)walkTo(a,m[0],m[1]);
            stepMove(a,dt,moveSpeed(a));return true;
          }
          if(!a.path||!a.path.length)walkTo(a,v.x,v.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      return false;
    }
    /* 管道机动：目标远、自己不在管道口时，先规划到能显著缩短距离的入口；
       站在口上就直接钻到离目标最近的出口。每夜最多 2 次、10 秒冷却。
       这是异形的核心位移能力，必须排在“没刀就游荡/补给”之前。 */
    /* 看不见人 ≠ 船上没人（取消全图锁敌的补位）：无可打目标时给"往哪走看看"——
       ① 本夜最后目击点（哪怕过追猎时效）；② 见过人最多的舱室任务点；③ 随机舱室巡逻。
       只服务位移与管道机动，绝不进出刀/开枪判定，否则等于换个名字把全图锁敌放回来。 */

    function huntSpotFor(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(G&&G.terminator){
        const tr=roomAt(a.x,a.y)||M.rooms.find(q=>_isBridgeRoom(q.id))||M.rooms[0];
        const tp=SKT2Space.idleSpot(tr);
        return {x:tp[0],y:tp[1]};
      }
      const mem=(a&&a.mind&&a.mind.mem)||[];
      let last=null;
      for(let k=mem.length-1;k>=0;k--){
        const e=mem[k];
        if(!e||e.kind!=='saw_agent'||e.night!==G.night)continue;
        last=e;break;
      }
      if(last)return {x:last.x,y:last.y};
      const cnt={};
      for(const e of mem){
        if(!e||e.kind!=='saw_agent'||e.night!==G.night||!e.room||e.room==='corridor')continue;
        cnt[e.room]=(cnt[e.room]||0)+1;
      }
      const here=roomIdAt(a.x,a.y);
      let room=null,bc=0;
      for(const k in cnt)if(cnt[k]>bc){bc=cnt[k];room=k;}
      if(!room){
        /* ③ 一点记忆都没有 ⇒ 去**任务点最多的舱室**蹲着看（真人异形没线索时也这么干）。
           刻意不随机：随机会让"会不会跨船找人"这类断言变成抛硬币。 */
        let bestN=0;
        const tally={};
        for(const p of M.points){
          if(p.room===here)continue;
          tally[p.room]=(tally[p.room]||0)+1;
        }
        for(const k in tally)if(tally[k]>bestN){bestN=tally[k];room=k;}
      }
      const pts=room?M.points.filter(p=>p.room===room):[];
      if(pts.length){
        /* 用舱室中心而不是随机某个点位：门禁要断言"选了哪个出口"，
           随机点位会让它变成抛硬币。"去那间屋看看"本来就是看房间，不是看某台设备。 */
        const rr=M.rooms.find(q=>q.id===room);
        if(rr){
          const cx=rr.rect[0]+rr.rect[2]/2, cy=rr.rect[1]+rr.rect[3]/2;
          const f=nearestFree(cx,cy);
          return {x:f[0],y:f[1]};
        }
      }
      const r=M.rooms.find(q=>q.id!==here)||M.rooms[0];
      if(r){const p=randIn(r);return {x:p[0],y:p[1]};}
      return null;
    }

    function aiAlien(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(G.meet||G.over)return;
      if(a.detained)return;
      /* 2026-11-21 用户裁定「异形会自保」：出刀后短暂逃离 ——
         _escapeT 内只要离案发点还近，就一路向外走，不接别的活、不逗留。 */
      if(a._escapeT>0){
        a._escapeT-=dt;
        const ep=a._escapeFrom||{x:a.x,y:a.y};
        if(Math.hypot(a.x-ep.x,a.y-ep.y)<7){
          a._escapePathT=(a._escapePathT||0)-dt;
          if(!a.path||!a.path.length||a._escapePathT<=0){
            const q=peer.safeEscapeSpot(a,ep);
            walkTo(a,q[0],q[1]);
            a._escapePathT=1.0;
          }
          stepMove(a,dt,moveSpeed(a));
          return;
        }
        a._escapeT=0;
      }
      /* 行走不设人为冻结：追击途中、换靶超时都不再站住（2026-11-19 用户裁定） */
      if(a._pathCD>0)a._pathCD-=dt;
      const rifleMode=!!(peer.isRifleMode&&peer.isRifleMode());
      if(rifleMode){
        if((a._aiFireCD||0)>0)a._aiFireCD=Math.max(0,a._aiFireCD-dt);
        if(peer.tickEconDecision)peer.tickEconDecision(a,dt);
      }
      peer.dropStaleFix(a);
      if(a.doing>0){
        /* ---- 假动作的反侦察 / 防备（2026-11-19 用户裁定）----
           ① 发现有非队友看得见我在演 → 干脆把这件事**真做完**（不再硬演给证人看）；
           ② 只听到脚步、还没被看见 → 有概率提前收手，先躲开。
           两条都只读「谁看得见我 / 我听见谁」，不读心智真值。 */
        if(a._doing==='fake'&&!a._fakeReal){
          /* 必须再按真实距离筛一次：watchersAt 的半径会被视野下限抬高到 7 格 */
          const near=peer.watchersAt(a,a.x,a.y,1.6).filter(w=>!isMate(a,w.i)&&
            Math.hypot(w.x-a.x,w.y-a.y)<=1.6).length;
          const seen=peer.watchersAt(a,a.x,a.y,5.5).filter(w=>!isMate(a,w.i)).length;
          if(near>0){
            if(Math.random()<SKSanity.DISGUISE.turnReal*dt){
              a._fakeReal=true;a._taskPt=a._fakePt;
              if(G.simMode&&G.simStats)G.simStats.fakeTurnReal=(G.simStats.fakeTurnReal||0)+1;
            }
          }else if(seen===0){
            /* 2026-11-21 用户裁定「大幅度削弱异形中断做任务的权重」：
               只有**别人视野范围内没有任何人看得见我**时，才可能选择中断；
               有人在看（seen>0）→ 一律把戏演完（不中断）。
               半径 5.5 格搜索 = 任何可能看见我的视野；贴着的人（near>0）已走上面的转真做。
               权重同时从 0.045 降到 0.012（-73%），听到脚步再 ×2 加成。 */
            const nz=a.mind&&a.mind.noise;
            const justHeard=!!(nz&&evNow()-nz.t<1.2&&Math.hypot(nz.x-a.x,nz.y-a.y)<7);
            const rate=SKSanity.DISGUISE.abortRate*(justHeard?2:1);
            if(Math.random()<rate*dt){
              a.doing=0;a._doing=null;a._fakeKind=null;a._fakeCD=SKSanity.DISGUISE.cooldown;
              a.path=null;   /* 提前收手后立刻改道，不再原地愣一下 */
              if(G.simMode&&G.simStats)G.simStats.fakeAborts=(G.simStats.fakeAborts||0)+1;
              return;
            }
          }
        }
        if(a.doing>0&&a._doing==='revive'){
          const rv=a._rv;
          if(!rv||!rv.alive||!rv.downed||rv.draggedBy!=null){a.doing=0;a._doing=null;a._rv=null;}
        }
        if(a.doing>0&&(a._doing==='ammo'||a._doing==='med')&&supplyCoolLeft(a._doing)>0){
          a.doing=0;a._doing=null;
        }
        if(a.doing>0&&a._doing==='search'){
          const b=a._sv!=null?G.agents[a._sv]:null, bp=b?bodyPos(b):null;
          const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
          if(!b||!bp||Math.hypot(bp[0]-a.x,bp[1]-a.y)>sr){
            a.doing=0;a._doing=null;a._sv=null;a._standDoing=null;a._moveHit=false;
          }
        }
        if(a.doing>0&&outBlocksDoing(a)){
          a.doing=0;a._doing=null;a._taskPt=null;a._fakePt=null;a._fakeKind=null;a._fakeReal=false;a.path=null;
        }
        if(a.doing>0){
          a.doing-=dt;
          if(a.doing<=0){
          if(a._doing==='fake'){
            a._doing=null;a.doing=0;
            /* 演完进入冷却：真人不会连着演，也避免一晚上刷出一堆信誉 */
            a._fakeCD=SKSanity.DISGUISE.cooldown;
            /* **洗白的兑现口**：目击者分不出真假，看到的就是"他在修设备/做任务"，
               所以照样按表面动作记分（WITNESS 表）。
               两种假动作写**两种** kind —— ALMOST.friendKinds=2 要的就是"种类"，
               合成一种的话异形永远凑不齐，伪装线在第二层就是死的。 */
            credBroadcast(a,a._fakeKind==='repair'?'fakeRepair':'fakeWork',a.x,a.y);
            if(G.simMode&&G.simStats){
              if(a._fakeKind==='task')G.simStats.fakeTasks++;
              else G.simStats.fakeRepairs++;
            }
            a._fakeKind=null;
            if(a._fakeReal&&a._fakePt!=null){a._fakeReal=false;a.doing=0;a._doing='task';finishDoing(a);return;}
            a._fakeReal=false;
          }
          else finishDoing(a);
          }
        }
        if(a.doing>0&&(a._doing==='fix'||a._doing==='revive'||a._doing==='fake')){
          const ctA=peer.chaseThreat(a);
          const thrA=(a._doing==='revive')?7.8:((a._doing==='fix')?6.5:5.5);
          if(ctA&&ctA.u>thrA&&Math.random()<Math.min(0.80,(ctA.u-thrA)*0.20*dt*10)){
            peer.dodgeOrFlee(a,dt,ctA.t);return;
          }
        }
        if(a.doing>0)return;
      }
      peer.updatePursuitPanic(a,dt);
      if((rifleMode?(peer.canShootWeapon&&peer.canShootWeapon(a)):(a.bullet>0))&&peer.pursuitPanicShot(a,dt))return;
      if(a._fleeT>0){
        a._fleeT-=dt;
        if(peer.gunDodgeStep(a,dt))return;
        if(!a.path||!a.path.length){
          const q=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          walkTo(a,q[0],q[1]);
        }
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        return;
      }
      /* 开局全员同舱：异形也必须遵守错峰延迟，立即散开走动不原地罚站 */
      if(a._delay>0){
        a._delay-=dt;
        if(!a.path||!a.path.length){
          const r=G.terminator?(roomAt(a.x,a.y)||M.rooms[0]):M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const p=randIn(r); walkTo(a,p[0],p[1]);
        }
        if(a.path&&a.path.length) stepMove(a,dt,moveSpeed(a));
        return;
      }
      /* 突然回头：身后贴上来一个人（异形刀 / 带枪开火） */
      if(peer.turnBack(a,dt))return;
      /* 杀完人后的"重返现场报告"计划：先离开、过几秒再回尸体旁拉铃。
         这是主动策略：用会议拖人类的时间，同时把自己包装成"发现尸体的人"；
         代价是尸体还热就有人来报，会被在场者记成可疑（见 buildMeetCtx 的 quick_report）。 */
      if(a._reportPlan){
        const p=a._reportPlan, v=G.agents[p.body];
        if(!v||!bodyPos(v)||bodyReported(v)||v.draggedBy!=null&&v.draggedBy!==a.i){
          a._reportPlan=null;
        }else if(p.wait>0){
          p.wait-=dt;
          if(p.direct){
            /* 直接报案：不绕去别处做不在场，原地稍等就拉铃 */
            const bp=bodyPos(v);
            if(bp&&Math.hypot(bp[0]-a.x,bp[1]-a.y)>SKSanity.MEET.reportR){
              if(!a.path||!a.path.length)walkTo(a,bp[0],bp[1]);
              stepMove(a,dt,moveSpeed(a));
            }else a.moving=false;
            return;
          }
          if(!a.path||!a.path.length){
            if(!p.spot||Math.hypot(p.spot[0]-a.x,p.spot[1]-a.y)<1.2)p.spot=reportAlibiSpot(a);
            if(p.spot)walkTo(a,p.spot[0],p.spot[1]);
          }
          stepMove(a,dt,moveSpeed(a));return;
        }else{
          const bp=bodyPos(v);
          const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
          const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
          /* 与玩家同一条距离（旧写 2.6，比玩家松 0.2 格）：贴着尸体才准拉铃；搜尸必须走近到 sr(1.3) 圈内 */
          if(d<=SKSanity.MEET.reportR&&losNow(a.x,a.y,bp[0],bp[1])){
            /* 回到自己做的尸体旁：四周没人且在搜尸圈内时先把死者身上的物资摸走，再拉铃报案 */
            if(d<=sr&&aiWantsLoot(a,v)&&!peer.watchersAt(a,bp[0],bp[1],7,v).length){
              a.path=null;a.moving=false;
              a.doing=SKSanity.LOOT.aiSearchTime;a._dur=SKSanity.LOOT.aiSearchTime;a._doing='search';a._sv=v.i;
              return;
            }
            if((a.reportLeft|0)<=0||!nightMeetLeft()){a._reportPlan=null;return;}
            a.reportLeft--;a.reportsUsed=(a.reportsUsed||0)+1;
            if(G.simMode&&G.simStats)G.simStats.reportsUsed=(G.simStats.reportsUsed||0)+1;
            markBodyReported(v);G.aiReportUsed=true;a._reportPlan=null;
            openMeeting('night',a,v);
            return;
          }
          if(!a.path||!a.path.length)walkTo(a,bp[0],bp[1]);
          stepMove(a,dt,moveSpeed(a));return;
        }
      }
      if(a._killBody!=null&&!a._killDecided){
        /* 每次行凶只掷一次骰子：有活人目击时更谨慎（15%），没人看见则更敢演（40%）。
           决定报案后还有一小段概率"直接原地拉铃"：不绕去别处做不在场，
           开会更快但更像凶手——大多数时候仍然先离开再回来。 */
        a._killDecided=true;
        const v=G.agents[a._killBody];
        /* 报告额度 / 本夜会议场次不够时，连"要不要演报案"都不再考虑
           （2026-11-02：报告成了稀缺资源，不能再按无限额度做计划） */
        if((a.reportLeft|0)<=0||!nightMeetLeft())return;
        if(v&&bodyPos(v)&&!bodyReported(v)){
          const wit=peer.recentWitness(a,20);
          /* 2026-11-02：报告不再有"拖时间"收益（会议不占夜晚时间），
             收益改成**误导价值**（现成的靶子 / 可栽赃的人）。
             但"杀了人自己报案"这个经典打法**保留**：没人看见时它是最强的误导动作
             （把自己摆在发现者位置上，还能把票引向别人），所以给一个下限 0.55；
             被人看见过就压到一半以下。 */
          const worth=Math.max(peer.alienReportWorth(a,v),wit?0:0.28);
          const p=Math.min(0.45,wit?worth*0.45:worth);
          if(Math.random()<p){
            a._reportT=0;a._reportBody=null;a._reportGo=null;
            const direct=Math.random()<(wit?0.2:0.35);
            a._reportPlan={body:v.i,wait:direct?0:5+Math.random()*7,
              spot:null,direct:direct};
            return;
          }
        }
      }
      /* 已认出队友倒下且手里有医疗包：优先救队友，别把他当尸体拖走 */
      if(alienMateRevive(a,dt))return;
      /* 钻管道冷却的递减统一放在 tickActs（每帧一次、玩家与 AI 同一个计时入口）。
         以前这里也减一次，配上 tickActs 就会**一帧减两次**；而写在 AI 循环里的
         "顺手也减一下玩家"更糟 —— 场上 4 只异形就等于玩家冷却 4 倍速。 */
      if(a._botCD>0)a._botCD-=dt;
      if(a._fakeCD>0)a._fakeCD-=dt;
      /* 挑目标的重估时机（2026-11-18 用户裁定「压低异形一直追某个人的欲望」）：
         原来只有"目标死了/倒下了"才会重挑 ⇒ 一只异形整夜咬死同一个人，
         这副死盯的样子本身就是阵营特征，玩家看一眼就知道谁在追人。
         现在每 HUNT.repickSec 秒重估一次；重估时在位目标吃 incumbentPen 惩罚、
         每个候选加 0~jitter 格扰动（不做 argmax，否则每次重算都回到同一个人，等于没改）。
         ⚠ 减黏性 = 异形变强的方向，历史 A/B（2026-11-06 目标承诺）给过反向 5pp 的量级，
         必须同 seed 蒙特卡洛实测确认，不许凭感觉定档。 */
      const HUNT=SKSanity.HUNT;
      const repick=a.target&&a.target.alive&&!a.target.downed&&
        a._targetT!=null&&(evNow()-a._targetT)>HUNT.repickSec;
      if(!a.target||!a.target.alive||a.target.downed||repick){
        /* 挑目标（2026-11-03 取消全图锁敌）：玩家异形只有一只手电，AI 不能拿全船实时坐标。
           三档信息：① 看得见→实时位置；② 本夜亲眼见过→最后目击位置，超 memorySec 不信；
           ③ 没印象→不进候选。平衡位移（找人变难），要 1000 局量。队友不打、被围观加风险、
           队友在追的让给队友、被晾过的暂时不碰。 */
        /* 谁公开指控过我：读会议记录的 _accusedBy（公开信息）+ heard 兜底。
           注意证言通道只投递给人类听众（异形收不到"指控我"的证言），
           所以必须用会议现场记录，不能只读 mind.heard。 */
        const accBy=new Set();
        for(const k in (a._accusedBy||{})){
          if(G.night-(a._accusedBy[k]||0)<=2)accBy.add(+k);   /* 2 夜内有效 */
        }
        for(const x of ((a.mind&&a.mind.heard)||[])){
          if(x&&x.tgt===a.i&&x.by!=null&&x.by!==a.i)accBy.add(x.by);
        }
        let best=null,bs=1e9,bx=0,by=0,fallback=null,fs=1e9,fx=0,fy=0;
        const mem=(a.mind&&a.mind.mem)||[];
        const stale=SKSanity.HUNT.memorySec;
        for(const h of G.agents){
          if(h===a||!h.alive||h.downed||h.detained)continue;
          if(isMate(a,h.i)&&!mateBetrayKillAllowed(a,h))continue;
          /* 刚被晾过的人：冷却期内不再列为首选（chaseCap 的配套，按人记） */
          if(a._chaseCD&&a._chaseCD[h.i]>evNow())continue;
          /* 第 4 个参数（退役的 SIGHT.aiCapR）2026-11-18 摘掉：aiCanSee 早就不看它了，
             留着只会让人误以为 AI 还有一个视距上限（R5.3）。 */
          const seenNow=aiCanSee(a,h.x,h.y);
          let hx=h.x,hy=h.y;
          if(!seenNow&&!G.terminator&&!lastAlienEvo(a)){
            let last=null;
            for(let k=mem.length-1;k>=0;k--){
              const e=mem[k];
              if(!e||e.kind!=='saw_agent'||e.subj!==h.i||e.night!==G.night)continue;
              if(evNow()-e.t>stale)continue;
              last=e;break;
            }
            if(!last)continue;                    /* ③ 没印象 ⇒ 不是候选 */
            hx=last.x;hy=last.y;
          }
          const d=Math.hypot(hx-a.x,hy-a.y);
          /* 暴露度代替布尔"有没有人看着"：连续量，亮房远处的人也算得进来。
             权重见 SKSanity.witnessWeight（贴脸 1.0 → 视野边缘 0.3）。 */
          const exp=peer.exposureAt(a,hx,hy,seenNow?h:null);
          const mateOnIt=G.agents.some(m=>m!==a&&m.alien&&isMate(a,m.i)&&m.alive&&
            m.target&&m.target.i===h.i);
          /* 正在站桩做任务/维修/领取的人更值得下手：优先度按距离减 12 格 ——
             但**看不见就不知道他在站桩**（以前这里偷看了全图状态）。 */
          const busy=seenNow&&h.doing>0;
          /* 他干过正经事（合闸 / 任务目击，T 正端）→ 在异形眼里更像对手，
             但这不是身份结论，只是"先处理更像人类的人"。见 SKSanity.HUMANISH。 */
          const hi=humanishOf(a,h.i);
          /* 性格进评分：激进的异形不怕被看见、更愿意扑正在做事的人；
             谨慎的相反，被围观就换目标。系数见 SKTrait.C（已被 TRAIT_GAIN 压缩）。
             H 乘在**整段风险分**上（距离 + 暴露 + 让队友），而不只是距离：
             h=1 的目标按 0.5× 计，h=0 按 1.25× 计。只乘距离的话，
             高 h 但被人围着的目标仍然会被暴露项压下去。 */
          const base=d+exp*SKTrait.C.knifeWatcherPenalty(a)+(mateOnIt?8:0)
            +(busy?SKTrait.C.knifeBusyBonus(a):0);
          let s=base*targetDistMul(hostileProb(a,h))
            -(hi?SKSanity.HUMANISH.pull*hi:0);
          /* 2026-11-18（HUNT）：重估时给"我正在追的这个人"一个惩罚，再给每个候选
             一点随机扰动 —— 前者让追久了会分心换人，后者保证不是每次重算都回到
             同一个 argmax（那等于把死盯换了个名字）。 */
          if(a.target&&h===a.target)s+=HUNT.incumbentPen;
          /* 灭口优先：公开指控过我的人，等效距离缩短 accuserPull 格 */
          if(accBy.has(h.i))s-=HUNT.accuserPull;
          s+=Math.random()*HUNT.jitter;
          const until=a._avoid&&(a._avoid[h.i]||0);
          if(until&&evNow()<until){
            if(d>6&&s<fs){fs=s;fallback=h;fx=hx;fy=hy;}
            continue;
          }
          if(s<bs){bs=s;best=h;bx=hx;by=hy;}
        }
        const prevT=a.target;
        a.target=best||fallback;
        /* 换靶立即弃旧路径（2026-11-19 停顿治理）：不沿上一个人的路线走完再回头 */
        if(a.target!==prevT){a.path=null;a._pathCD=0;}
        /* 目标位置记"选择时看到/记得的那格"，不是实时坐标，否则追击仍是全图锁敌 */
        if(a.target){a._targetT=evNow();a._tgtPos={x:best?bx:fx,y:best?by:fy,t:evNow()};}
        else a._tgtPos=null;
      }
      /* 现场目击者优先：异形自己看见谁在视线里，就去处理谁；队友除外 */
      if(a.knife>0&&a.mind&&a.mind.seenBy){
        let wit=null,bd=1e9;
        for(const k in a.mind.seenBy){
          const e=a.mind.seenBy[k];
          if(evNow()-e.t>SKSanity.HUNT.memorySec)continue;   /* 与挑目标同一份记忆时效 */
          const w=G.agents[+k];
          if(!w||!w.alive||w.downed||w.detained||w===a||isMate(a,w.i))continue;
          /* 只处理此刻真的看得见的目击者；看不见的人只能留在记忆里，不能读实时坐标 */
          if(!aiCanSee(a,w.x,w.y))continue;
          const d=Math.hypot(w.x-a.x,w.y-a.y);
          if(d<bd){bd=d;wit=w;}
        }
        if(wit&&a.target!==wit){
          const cur=a.target&&a._tgtPos?
            Math.hypot(a._tgtPos.x-a.x,a._tgtPos.y-a.y):1e9;
          const wd=Math.hypot(wit.x-a.x,wit.y-a.y);
          /* 目击者优先但不为远处证人放弃贴脸目标；判据是"此刻看得见"(R5.3)，非固定 wd<12。
             seenBy 最近者随移动每帧变，曾一秒切十几次原地抽搐；现要明显更近且过冷却才换。 */
          if(aiCanSee(a,wit.x,wit.y)&&wd+HUNT.witSwapMargin<cur&&
            evNow()-(a._witSwapT||0)>HUNT.witSwapCD){
            a.target=wit;a._targetT=evNow();a._witSwapT=evNow();
            a._tgtPos={x:wit.x,y:wit.y,t:evNow()};
            a.path=null;a._pathCD=0;a._repathT=0;
          }
        }
      }
      let tgt=a.target,tx=0,ty=0,seenNow=false;
      if(tgt){
        seenNow=aiCanSee(a,tgt.x,tgt.y);
        if(seenNow||G.terminator||lastAlienEvo(a)){tx=tgt.x;ty=tgt.y;a._tgtPos={x:tx,y:ty,t:evNow()};}
        else if(a._tgtPos&&evNow()-a._tgtPos.t<=HUNT.memorySec){tx=a._tgtPos.x;ty=a._tgtPos.y;}
        else if(a._tgtPos){
          a._chaseCD=a._chaseCD||{};a._chaseCD[tgt.i]=evNow()+HUNT.chaseGiveUp;
          a.target=null;tgt=null;a._tgtPos=null;a.path=null;a._pathCD=0;
        }
        else {tx=tgt.x;ty=tgt.y;}   /* 夹具直写 target 无快照：退回实时坐标 */
      }
      /* 到了最后目击点还没看见人 ⇒ 线索用完转 huntSpotFor，并给冷却避免反复锁同格 */
      if(tgt&&!seenNow&&Math.hypot(tx-a.x,ty-a.y)<1.2){
        a._chaseCD=a._chaseCD||{};a._chaseCD[tgt.i]=evNow()+HUNT.chaseGiveUp;
        a.target=null;tgt=null;a._tgtPos=null;a.path=null;a._pathCD=0;
      }
      let td=tgt?Math.hypot(tx-a.x,ty-a.y):1e9;
      /* 位移目的地（看不见人时的"去找人"）：只给管道机动用，不进任何攻击判定 */
      const hunt=tgt?null:huntSpotFor(a);
      const pipeTgt=tgt?{x:tx,y:ty}:hunt;
      const pipeD=hunt&&!tgt?Math.hypot(hunt.x-a.x,hunt.y-a.y):td;
      /* 异形有子弹也会开枪：试点步枪模式按 0.125s 连射控枪 + 切副手枪补刀 + 换弹缩掩体；经典/护送保持原逻辑 */
      if(rifleMode&&peer.prepareRifleEngage){
        const wsA=peer.prepareRifleEngage(a,0,tgt,td);
        if(wsA.needsCover){
          const thR=tgt||peer.gunThreatFrom(a);
          if(thR&&peer.seekCoverForReload&&peer.seekCoverForReload(a,dt,thR))return;
        }else if(wsA.canFire&&tgt&&(!isMate(a,tgt.i)||mateBetrayKillAllowed(a,tgt))&&(td>SKSanity.REACH.knife||a.knife<=0)&&
          td<=SKSanity.SHOT.range&&losNow(a.x,a.y,tgt.x,tgt.y)){
          const blocked=_shotBlocked(a.x,a.y,tgt.x,tgt.y);
          if(global.SKBotBase&&typeof global.SKBotBase.tickCoverCombat==='function'&&(a.knife<=0||!blocked)){
            /* 接入四级掩体母底：low/knee 贴背架枪、high/glass 探头短点射；有刀且被挡时不抢占近战追击 */
            const covRes=global.SKBotBase.tickCoverCombat(_coverCtx,a,dt,tgt,{maxDist:5.0,preferHalfCover:true,allowRetreat:false});
            if(!blocked&&covRes.canShoot&&a._covPhase!=='duck'){
              if(!covRes.handled)a.path=null;
              a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
              if((a._aiFireCD||0)<=0){
                if(fireShot(a,tgt))a._aiFireCD=wsA.fireInterval;
              }
              return;
            }
            if(covRes.handled)return;
            if(blocked&&a.knife<=0){
              const pk=peer.computePeekSpot?peer.computePeekSpot(a,tgt.x,tgt.y):null;
              if(pk){
                peer.repathToTarget(a,dt,pk.x,pk.y,'apeek:'+tgt.i,0.35);
                peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);return;
              }
            }
          }else if(blocked){
            if(a.knife<=0){
              const pk=peer.computePeekSpot?peer.computePeekSpot(a,tgt.x,tgt.y):null;
              if(pk){
                peer.repathToTarget(a,dt,pk.x,pk.y,'apeek:'+tgt.i,0.35);
                peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);return;
              }
            }
          }else{
            a.path=null;a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
            if((a._aiFireCD||0)<=0){
              if(fireShot(a,tgt))a._aiFireCD=wsA.fireInterval;
            }
            return;
          }
        }else if(wsA.outOfAmmo&&a.knife<=0&&peer.seekAmmoOrMeleeFallback){
          const fbA=peer.seekAmmoOrMeleeFallback(a,dt,tgt);
          if(fbA==='seek_ammo'||fbA==='melee_hit')return;
        }
      }else if(a.bullet>0&&tgt&&(!isMate(a,tgt.i)||mateBetrayKillAllowed(a,tgt))&&(td>SKSanity.REACH.knife||a.knife<=0)&&
        td<=SKSanity.SHOT.range&&losNow(a.x,a.y,tgt.x,tgt.y)){
        const blocked=_shotBlocked(a.x,a.y,tgt.x,tgt.y);
        if(global.SKBotBase&&typeof global.SKBotBase.tickCoverCombat==='function'&&(a.knife<=0||!blocked)){
          const covRes=global.SKBotBase.tickCoverCombat(_coverCtx,a,dt,tgt,{maxDist:5.0,preferHalfCover:true,allowRetreat:false});
          if(!blocked&&covRes.canShoot&&a._covPhase!=='duck'){
            if((a._shotCheckCD=(a._shotCheckCD||0)-dt)<=0){
              a._shotCheckCD=0.35;
              if(Math.random()<SKSanity.SHOT.alienFireP){
                if(!covRes.handled)a.path=null;
                a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
                fireShot(a,tgt);return;
              }
            }
          }
          if(covRes.handled&&a.knife<=0)return;
        }else if(blocked){
          if(a.knife<=0){
            const pk=peer.computePeekSpot?peer.computePeekSpot(a,tgt.x,tgt.y):null;
            if(pk){
              peer.repathToTarget(a,dt,pk.x,pk.y,'apeek:'+tgt.i,0.35);
              peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);return;
            }
          }
        }else if((a._shotCheckCD=(a._shotCheckCD||0)-dt)<=0){
          a._shotCheckCD=0.35;
          if(Math.random()<SKSanity.SHOT.alienFireP){
            a.path=null;a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
            fireShot(a,tgt);return;
          }
        }
      }
      if(a.bullet>0&&(!tgt||td>SKSanity.SHOT.range)&&(a._botShotCD=(a._botShotCD||0)-dt)<=0){a._botShotCD=SKSanity.SHOT.botShotCheck;
        for(const k of ['medbot','secbot']){const bp=botDead(k)?null:botPos(k),pr=k==='medbot'?SKSanity.SHOT.alienMedbotP:SKSanity.SHOT.alienSecbotP;if(bp&&Math.hypot(bp.x-a.x,bp.y-a.y)<=SKSanity.SHOT.range&&losNow(a.x,a.y,bp.x,bp.y)&&!_shotBlocked(a.x,a.y,bp.x,bp.y)){if(Math.random()<pr){a.path=null;a._aimAng=Math.atan2(bp.y-a.y,bp.x-a.x);fireShotBot(a,k);return;}}}}
      /* 保安扇形内动手会被拘留：先退开，过几秒再找机会 */
      if(a._secAvoidT>0){
        a._secAvoidT-=dt;
        if(!a.path||!a.path.length){
          const r=M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const p=randIn(r);walkTo(a,p[0],p[1]);
        }
        stepMove(a,dt,moveSpeed(a));return;
      }
      /* 破坏诱杀埋伏（2026-11-22）：不在原地木桩死盯，而是在附近小范围自然游走巡视，
         假装路过或查看周围，视野内发现落单修理者再伏击（不让人类玩家一眼看穿）。 */
      if(a._ambush){
        const am=a._ambush;
        const faultAlive=G.dmg&&G.dmg.some(d=>d.room===am.room);
        const crowd=peer.watchersAt(a,a.x,a.y,8,null).filter(w=>!isMate(a,w.i));
        const prey=(seenNow&&td<6.5)||(crowd.length===1&&Math.hypot(crowd[0].x-am.x,crowd[0].y-am.y)<5.5);
        if(a.knife<=0||!faultAlive||evNow()>am.until||crowd.length>=SKSanity.KNIFE.witnessCap||prey){
          if(prey&&crowd.length===1&&!tgt){
            a.target=crowd[0];tgt=crowd[0];seenNow=true;
            a._targetT=evNow();a._tgtPos={x:tgt.x,y:tgt.y,t:evNow()};
            td=Math.hypot(tgt.x-a.x,tgt.y-a.y);
          }
          a._ambush=null;
        }else if(am.spot){
          if(!a.path||!a.path.length){
            const dr=M.rooms.find(q=>q.id===am.room);
            const p=dr&&Math.random()<0.65?randIn(dr):am.spot;
            if(free(p[0],p[1]))walkTo(a,p[0],p[1]);
          }
          stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 拉闸 / 破坏进入效用表（2026-11-01）：不再有拉闸手与破坏手，
         也不再被「5 格内有活人」卡死 —— 是否跑图由 alienPlan 的量化收益决定。
         拉闸保留风险骰（站桩秒数越长越谨慎）；破坏与保安拘捕完全解耦
         （在军械库拆也照拆，被保安看见就是普通危险行为，走 pendingCrime 拘留链）。 */
      /* 效用表每 0.5 秒重算一次：用秒级 CD 而不是 evNow()——
         批量模拟/暂停时模拟时钟不走，evNow 差值恒 0 会让计划永不重算（实测踩过）。 */
      a._planCD=(a._planCD||0)-dt;
      if(a._planCD<=0||!a._plan){
        a._planCD=0.5;a._plan=alienPlan(a,td);
      }
      if(a._plan&&a._plan.id!=='chase'){
        /* 拆机器人：有刀走 knifeBot（与玩家同源），无刀且未破坏时走 sabotageBot（停摆+不红身+不断电） */
        if(a._plan.id==='bot'&&a._plan.kind){
          const q=botPos(a._plan.kind);
          if(q&&(a.knife>0||(!a.sabUsed&&!G.terminator))){
            const d=Math.hypot(q.x-a.x,q.y-a.y);
            if(d<1.8){
              const wc=peer.watchersAt(a,q.x,q.y,7,null).filter(w=>!isMate(a,w.i)).length;
              if(wc>=SKSanity.SABOTAGE.witnessCap&&!G.terminator){
                a._botCD=6;a._plan=null;return;
              }
              if(a.knife>0&&knifeBot(a,a._plan.kind))a._botCD=10;
              else if(!a.sabUsed&&!G.terminator&&sabotageBot({kind:a._plan.kind},q,a))a._botCD=10;
              a._plan=null;return;
            }
            peer.repathToTarget(a,dt,q.x,q.y,'bot:'+a._plan.kind,0.8);
            stepMove(a,dt,moveSpeed(a));return;
          }
          a._plan=null;
        }else if(a._plan.id==='breaker'&&!a.sabUsed&&!G.terminator){
          const br=M.facility.find(f=>f.kind==='breaker');
          if(br&&G.lightState!==2){
            const d=Math.hypot(br.x-a.x,br.y-a.y);
            if(d<BREAKER_USE_R){
              /* 理智线（2026-11-01）：拉闸是"当着人不敢做"的典型动作。
                 有人看着 / 太显眼 / 在人群里 —— 三条任一命中就今晚不再考虑，
                 不再用「站桩秒数越长越谨慎」这种把风险折算成概率的旧写法。 */
              const B=SKSanity.BREAKER;
              const wc=peer.watchersAt(a,br.x,br.y,8,null).filter(w=>!isMate(a,w.i)).length;
              const conceal=1-peer.exposureAt(a,br.x,br.y);
              /* 2026-11-18：删掉第三条 `crowdAt(...,crowdR)>=crowdN`（10 格内 ≥3 人）。
                 "有人能看见这一下"已经由 wc（同一条视野判据）覆盖，且这条更严格（≥1 就不干）；
                 留着两份就是同一个概念两处定义（红线 14）。 */
              if(wc>=B.witnessCap||conceal<B.minConceal){
                a._breakerSkip=G.night;a._plan=null;return;
              }
              a.sabUsed=true;a.doing=breakerOffTime();a._dur=a.doing;a._doing='breaker';
              return;
            }
            if(!a.path||!a.path.length)walkTo(a,br.x,br.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }else if(a._plan.id==='disguise'&&a._plan.key){
          /* 伪装 / 贵信号：进点即开始，不需要额外交互。
             假动作走 _doing='fake'（不产生任何进度）；
             当众合闸走 _doing='breaker'（灯真的会亮 —— 这就是代价）；
             **真修 / 真救走与玩家、AI 人类完全同一条入口**（startFix / _doing='revive'），
             不新造结算，杜绝"AI 有特权、玩家没有"的失衡。
             真做的事各夜一次（成本太高），假动作不设每夜上限、只靠 cooldown。 */
          const g=a._plan;
          if(Math.hypot(g.x-a.x,g.y-a.y)<SKSanity.DISGUISE.arriveR){
            a._plan=null;a.path=null;a.moving=false;
            a._lastFake={key:g.key,t:(G.playT||0)};
            if(g.kind==='realFix'){
              a._realFixN=G.night;
              if(G.simMode&&G.simStats)G.simStats.realFixes=(G.simStats.realFixes||0)+1;
              if(g.fault&&G.dmg.indexOf(g.fault)>=0){startFix(a,g.fault);return;}
              a._doing=null;a.doing=0;return;
            }
            if(g.kind==='realRevive'){
              const v=G.agents[g.subj];
              a._realReviveN=G.night;
              if(G.simMode&&G.simStats)G.simStats.realRevives=(G.simStats.realRevives||0)+1;
              if(v&&v.alive&&v.downed&&a.medkit>0){
                a.doing=SKSanity.STAND.revive;a._dur=SKSanity.STAND.revive;a._doing='revive';a._rv=v;
              }
              return;
            }
            if(g.kind==='realTask'){
              if((G.prog||0)<SKSanity.WIN.pts-(SKSanity.DISGUISE.realTaskStopLeft||6)&&M.points[g.pt]){
                startTask(a,M.points[g.pt],false);
              }else{a._doing=null;a.doing=0;}
              return;
            }
            a._breakerGoal=null;
            a._fakeKind=(g.kind==='fakeTask')?'task':(g.kind==='breakerOn'?'breaker':'repair');
            a._fakePt=(g.pt!=null?g.pt:null);
            a.doing=g.dur;a._dur=g.dur;
            a._doing=(g.kind==='breakerOn'?'breaker':'fake');
            return;
          }
          if(!a.path||!a.path.length)walkTo(a,g.x,g.y);
          stepMove(a,dt,moveSpeed(a));return;
        }else if(a._plan.id==='sabotage'&&!a.sabUsed&&a._plan.room&&sabRoomOk(a._plan.room)){
          /* 落点只在选定舱室时抽一次并缓存：每帧重抽会让它一直改目标 */
          if(!a._sabSpot||a._sabSpot.room!==a._plan.room)a._sabSpot=sabSpot(a._plan.room);
          const sp=a._sabSpot;
          if(sp){
            /* 理智线：动手前先确认那台设备周围没人看着，有人就换一间、8 秒内不再选 */
            const S=SKSanity.SABOTAGE;
            const wc=peer.watchersAt(a,sp.x,sp.y,7,null).filter(w=>!isMate(a,w.i)).length;
            const conceal=1-peer.exposureAt(a,sp.x,sp.y);
            /* 同上：破坏也不再用固定格数数"人群"，只数**能看见这一下的人** */
            if(wc>=S.witnessCap||conceal<S.minConceal){
              a._sabSkipRoom=a._plan.room;a._sabSkipUntil=evNow()+8;
              a._sabSpot=null;a._plan=null;return;
            }
            /* **进舱即下手，不需要走到那台设备前**（2026-11-01 用户裁定）。
               破坏点仍然是任务点上的那台设备（G.dmg 的坐标就是它），
               但异形本人不必"蹲在设备前拆"—— 那样既不拟真，也让破坏变得很难做成。
               玩家侧 sabTick 同口径：进入舱室即引爆。 */
            if(roomIdAt(a.x,a.y)===a._plan.room||Math.hypot(a.x-sp.x,a.y-sp.y)<SKSanity.REACH.sabotage){
              const rid=a._plan.room, preyIdx=a._plan.sealPrey;
              a._plan=null;a._sabSpot=null;
              damageRoom(a,rid,sp);
              if(preyIdx!=null){
                const pv=G.agents[preyIdx];
                if(pv&&pv.alive&&!pv.downed){
                  a.target=pv;a._tgtPos={x:pv.x,y:pv.y};a.path=null;
                }
              }
              return;
            }
            if(!a.path||!a.path.length)walkTo(a,sp.x,sp.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }
        a._plan=null;   /* 计划失效（房间被拆掉/已断电等）：下一帧重算 */
      }
      /* 机器人已统一由上方 alienPlan（效用表 + _botCD + 目击者检查）调度，不再重复分叉 */
      /* 正在拖尸：先拖到藏尸点；若活人贴脸且看得见，松手应战。
         计划性的破坏技优先于机会性的藏尸，所以这一段排在破坏之后。 */
      /* 发现高敌对单位正在自救且周围安全 → 主动拖拽打断其自救 */
      if(a.drag==null&&peer.interruptHostileSelfRevive(a,dt))return true;
      if(a.drag!=null&&a._dragHostile!=null&&a.drag===a._dragHostile){
        const v=G.agents[a.drag];
        a._dragHostileT=(a._dragHostileT||0)-dt;
        const seen=peer.watchersAt(a,a.x,a.y,6.5).filter(w=>!isMate(a,w.i));
        if(!v||!v.alive||!v.downed||a._dragHostileT<=0||(seen.length&&a._dragHostileT<=(SKSanity.SUPPLY.interruptDragT||3)-0.6)){
          if(v){a._interruptCD=a._interruptCD||{};a._interruptCD[v.i]=evNow()+4.5;}
          peer.releaseDragBy(a,true);return false;
        }
        if(!a.path||!a.path.length){
          const spot=peer.hideSpotFor(roomIdAt(a.x,a.y));
          if(spot)walkTo(a,spot[0],spot[1]);
        }
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        return true;
      }
      if(a.drag!=null){
        const ctDragA=peer.chaseThreat(a);
        if(ctDragA&&ctDragA.u>9.0&&Math.random()<Math.min(0.75,(ctDragA.u-9.0)*0.20*dt*10)){
          peer.dodgeOrFlee(a,dt,ctDragA.t);return;
        }
        const v=G.agents[a.drag];
        if(!v||!bodyPos(v))peer.releaseDragBy(a,true);
        else{
          /* 拖尸尽量避开活人：有非队友在 6.5 格内且看得见，先松手走开，
             过几秒再回来；比拖着尸体从人堆里穿过更安全。 */
          const seen=peer.watchersAt(a,a.x,a.y,6.5).filter(w=>!isMate(a,w.i));
          if(seen.length){
            peer.releaseDragBy(a,true);a._hideCD=8;a._hideSpot=null;a._hideRoom=null;
            return;
          }
          const danger=!!(tgt&&seenNow&&td<4.5);
          if(!danger){
            const vp=bodyPos(v);
            const spot=a._hideSpot||peer.hideSpotFor(a._hideRoom||roomIdAt(vp[0],vp[1]));
            if(!spot)peer.releaseDragBy(a,true);
            else if(Math.hypot(a.x-spot[0],a.y-spot[1])<1.2){
              peer.releaseDragBy(a,true);
              a._hideCD=25;a._hides=(a._hides||0)+1;a._hideSpot=null;a._hideRoom=null;
              return;
            }else{
              if(!a.path||!a.path.length){const c0=a._pathCD||0;walkTo(a,spot[0],spot[1]);if(!a.path&&(a._pathCD||0)>c0){peer.releaseDragBy(a,true);a._hideCD=12;a._hideSpot=null;a._hideRoom=null;return;}}   /* 藏尸点走不到就松手 + 12 秒冷却，别抱着尸体杵着 */
              stepMove(a,dt,moveSpeed(a));return;
            }
          }else peer.releaseDragBy(a,true);
        }
      }
      /* 藏尸：附近没有活人、没有目击者时，把尸体拖到房间角落/远离门与任务点处。
         濒死者还可能有救，只有确实没人可追（>12 格）才拖；每夜最多 2 次并有冷却；
         藏尸目的地永远排除医疗间/会议室，并尽量拖到离医疗间更远的舱室，
         降低尸体被医疗无人机/队友发现并复活的机会。 */
      if(!a.drag&&(a._hideCD||0)<=0&&(a._hides||0)<2&&!peer.recentWitness(a,25)){
        const v=peer.findHideBody(a);
        const bp=v?bodyPos(v):null;
        const busy=!!(v&&v.alive&&v.downed);
        if(bp&&td>(busy?12:6)){
          /* 有人在看就不动手：藏尸本身不能制造目击者 */
          const seen=peer.watchersAt(a,bp[0],bp[1],6.5).filter(w=>!isMate(a,w.i));
          if(seen.length){a._hideCD=7;}
          else{
            const dest=peer.hideRoomFor(roomIdAt(bp[0],bp[1]),bp[0],bp[1]);
            const spot=peer.hideSpotFor(dest);
            if(spot&&Math.hypot(bp[0]-spot[0],bp[1]-spot[1])>2.0){
              if(Math.hypot(bp[0]-a.x,bp[1]-a.y)<2.0){
                a._hideSpot=spot;a._hideRoom=dest;a.path=null;
                if(peer.startDrag(a,v))return;
                a._hideSpot=null;a._hideRoom=null;
              }
              if(!a.path||!a.path.length)walkTo(a,bp[0],bp[1]);
              stepMove(a,dt,moveSpeed(a));return;
            }
          }
        }
      }
      const preReady=a.knife<=0&&(a.knifeCD||0)>0&&(a.knifeCD||0)<=((SKSanity.KNIFE&&SKSanity.KNIFE.preReadySec)||12);
      if(a.knife<=0&&!preReady&&alienSupport(a,dt))return;
      /* 杀人优先、物资后置：有刀且附近 12 格内有目标时先追杀；仅当附近无可下手目标时才顺手领物资/装忙 */
      if(a.knife>0&&td>12&&alienSupport(a,dt))return;
      /* 管道排在补给/伪装之后、没刀游荡之前，否则刀用完永远走不到管道口 */
      if(peer.alienPipeMove(a,dt,pipeTgt,pipeD))return;
      if(a.knife<=0){
        /* 方案 A：临近回刀（≤12s）提前靠向孤立人类或破坏点蹲伏等待第二刀 */
        if(preReady){
          let ambushTgt=tgt&&td>2.6?tgt:null;
          if(!ambushTgt){
            const h=huntSpotFor(a);
            if(h){
              if(!a.path||!a.path.length)walkTo(a,h.x,h.y);
              stepMove(a,dt,moveSpeed(a));return;
            }
          }else{
            if(!a.path||!a.path.length)walkTo(a,ambushTgt.x,ambushTgt.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }
        if(!a.path||!a.path.length){const r=G.terminator?(roomAt(a.x,a.y)||M.rooms[0]):M.rooms[Math.floor(Math.random()*M.rooms.length)];const p=randIn(r);walkTo(a,p[0],p[1]);}
        stepMove(a,dt,moveSpeed(a)); return;
      }
      if(!tgt){
        /* 无目标也走：到最后目击点巡逻，到同一格还没线索就换舱，不站定 */
        let h=huntSpotFor(a);
        if(h&&Math.hypot(h.x-a.x,h.y-a.y)<1.5){
          const r=G.terminator?(roomAt(a.x,a.y)||M.rooms[0]):M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const p=randIn(r);h={x:p[0],y:p[1]};
        }
        if(h){if(!a.path||!a.path.length)walkTo(a,h.x,h.y);stepMove(a,dt,moveSpeed(a));}
        return;
      }
      /* 追击硬上限：repick 只是重打分，这条是与打分无关的硬线——
         连续追同一人超 chaseCap 秒主动放弃，冷却期不再选他；放弃/换靶都不停站 */
      const HC=SKSanity.HUNT;
      if(a._chaseId!==tgt.i){a._chaseId=tgt.i;a._chaseT=0;}
      if(!a.target)a._chaseT=0;
      a._chaseT=(a._chaseT||0)+dt;
      if(a._chaseT>HC.chaseCap){
        a._chaseCD=a._chaseCD||{};
        a._chaseCD[tgt.i]=evNow()+HC.chaseGiveUp;
        a._chaseId=null;a._chaseT=0;a.target=null;a.path=null;a._pathCD=0;
        const h=huntSpotFor(a);
        if(h){walkTo(a,h.x,h.y);stepMove(a,dt,moveSpeed(a));}
        return;
      }
      if(seenNow&&td<=SKTrait.C.knifeReach(a)){
        /* 扑击/近战线若被走廊 OBB 掩体挡住，禁止隔墙空挥，改为沿掩体开口绕切 */
        if(peer.shotLineBlocked&&peer.shotLineBlocked(a.x,a.y,tgt.x,tgt.y)){
          const pk=peer.computePeekSpot?peer.computePeekSpot(a,tgt.x,tgt.y):null;
          if(pk){
            peer.repathToTarget(a,dt,pk.x,pk.y,'cut:'+tgt.i,0.35);
            peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);
            return;
          }
        }else{
          a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
          if(secbotWouldSee(a.x,a.y)){
            a._secAvoidT=2.5;a.target=null;a.path=null;a._pathCD=0;
            const r=G.terminator?(roomAt(a.x,a.y)||M.rooms[0]):M.rooms[Math.floor(Math.random()*M.rooms.length)];
            const p=randIn(r);walkTo(a,p[0],p[1]);peer.stepMoveSafe(a,dt,moveSpeed(a));
            return;
          }
          /* 理智兜底：两条与性格无关的硬线先过——① 目击者≥witnessCap(3)放弃；
             ② 隐蔽度 1-exposure<minConceal 换时机（抓"亮房 10 格外有人"）。
             过后性格才在 0.34~0.66 浮动；与回头刀共用 knifeBlocked（2026-11-19）。 */
          if(peer.knifeBlocked(a,tgt)){
            if(!a._avoid)a._avoid={};
            a._avoid[tgt.i]=evNow()+12;
            a.target=null;a.path=null;
            const q=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
            walkTo(a,q[0],q[1]);peer.stepMoveSafe(a,dt,moveSpeed(a));
            return;
          }
          knife(a,tgt); return;
        }
      }
      /* 追击途中若正对敌方枪口锥（非贴脸出刀距离），先侧向走位躲避 */
      if(td>(SKTrait.C.knifeReach(a)+0.8)&&peer.gunDodgeStep(a,dt))return;
      /* 追击全程连续移动：没有随机停顿；A10（2026-11-20）路径绑定目标 +
         判定点(tx/ty)移动 ≥0.8 格就每 0.2 秒重排一次 —— 只认实时可见点或最后目击快照，不读全图坐标 */
      if(tgt)peer.repathToTarget(a,dt,tx,ty,tgt.i,0.8);
      else if(!a.path||!a.path.length)walkTo(a,tx,ty);
      peer.stepMoveSafe(a,dt,moveSpeed(a),tx,ty);
    }
    
    /* ---- 动作表现（纯视觉，不改变判定）：出手/受击短动作 ---- */


    return {
      mateBetrayKillAllowed,
      reportAlibiSpot,
      alienAudienceInfo,
      audienceHotRooms,
      disguiseOptions,
      disguiseRiskParts,
      alienPlan,
      alienSupport,
      ambushSpotFor,
      alienMateRevive,
      huntSpotFor,
      aiAlien
    };
  }

  global.SKAlienBrain = { create };
})(typeof window !== 'undefined' ? window : globalThis);

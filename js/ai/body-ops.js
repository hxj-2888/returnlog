/* =============================================================
 * SKBodyOps · AI 尸检 / 拖拽 / 报告 / 医疗搬运
 * 职责：拖拽状态机 / 搜尸 / 报告判断 / 藏尸点 / 医疗间转运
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

    /* 当前生效地图：切图后 must 以 SKMaps.current() 为准，避免模块级缓存停在上一张图 */
    function curMap(){
      return (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) || M;
    }
    let HIDE_SPOTS = {};
    let HIDE_SPOTS_MAP = null;
    const grudgeOf = (a, i) => ((a && a.mind && a.mind.grudge && a.mind.grudge[i]) || 0);
    function draggerOf(victim){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!victim)return null;
      for(const a of G.agents) if(a.drag!=null&&a.drag===victim.i)return a;
      return null;
    }

    function syncDragOf(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||a.drag==null||G.meet)return;
      const v=G.agents[a.drag];
      if(!v||!bodyPos(v)||!a.alive||a.downed||a.detained||G.over){
        releaseDragBy(a,true);return;
      }
      const bp=bodyPos(v);
      const dx=bp[0]-a.x, dy=bp[1]-a.y, d=Math.hypot(dx,dy);
      const want=0.62;
      if(d>want){
        const f=nearestFree(a.x+dx/d*want,a.y+dy/d*want);
        if(v.alive){ v.x=f[0]; v.y=f[1]; }
        else { v.bodyX=f[0]; v.bodyY=f[1]; }
        if(!v.bodyMoved){
          const ox=v.alive?v.downX:v.deathX, oy=v.alive?v.downY:v.deathY;
          if(ox!=null&&Math.hypot(f[0]-ox,f[1]-oy)>1.2)v.bodyMoved=true;
        }
      }
      /* 正向信任：把**还活着的伤员**拖进医疗间，是明确的好事（和拖尸体去藏尸相反）。
         同一夜只记一次，避免来回进出刷分。 */
      if(v.alive&&!a._credMed&&inMedRoom(a.x,a.y)){
        a._credMed=true;
        credBroadcast(a,'dragToMed',a.x,a.y);
      }
      /* 尸体被拖离医疗间 2.2 格以上：附近的活人目击一次“反常拖尸”，只加嫌疑 */
      if(!v.alive&&!a._dragAway){
        const mc=medCenter();
        const dm=mc?Math.hypot(a.x-mc[0],a.y-mc[1]):0;
        if(mc&&dm>(a._dragMedD0||dm)+2.2){
          a._dragAway=true;
          dragAwayNotice(a,v);
        }
      }
    }

    function startDrag(a,v,silent){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!v||a===v)return false;
      if(!a.alive||a.downed||a.detained)return false;
      if(!bodyPos(v)||v.draggedBy!=null)return false;
      if(a.drag!=null)releaseDragBy(a,true);
      a.drag=v.i; v.draggedBy=a.i;
      a._dragAway=false;
      { const mc0=medCenter(); a._dragMedD0=mc0?Math.hypot(a.x-mc0[0],a.y-mc0[1]):0; }
      const bp0=bodyPos(v);
      logEvent('drag_start',{actor:a.i,victim:v.i,downed:!!v.downed,
        room:bp0?roomIdAt(bp0[0],bp0[1]):null,
        x:bp0?+bp0[0].toFixed(1):null,y:bp0?+bp0[1].toFixed(1):null});
      a._reportT=0; a._reportBody=null; a._reportGo=null; a._sawBody=null;
      if(a===G.me&&!G.spectMode){
        G.drag=v.i;
        const tag=document.getElementById('dragtag'); if(tag)tag.classList.remove('hide');
        if(!silent){SND.drag(0.7);hear(a.x,a.y,'drag',0.8);toast('拖拽 '+v.name+' · 移动变慢，再按 X 放下');}
      }
      if(!silent){
        const bp=bodyPos(v);
        if(bp)noticeAction(a,bp[0],bp[1],6,'drag',v);
        aiHear('drag',a.x,a.y,8,{actor:a});
        if(a!==G.me)hear(a.x,a.y,'drag',0.6);
      }
      /* 濒死致盲（2026-12-15）：被击倒期间无法分辨拖尸者身份，不写 saw_drag / credAdd */
      /* R20.5：尸体被拖走的那一刻，所有正在搜它 / 正在救它的人都要中断 ——
         不许出现"人已经把尸体拖出半张图，另一个人还在原地读条"。
         施救同一条（2026-11-20 用户裁定）：**被拖拽期间救不活**，两侧一致。 */
      for(const x of G.agents){
        const sv=x._doing==='search'&&x._sv===v.i, rv=x._doing==='revive'&&x._rv===v;
        const srv=x===v&&x._doing==='selfRevive';
        if(sv||rv||srv){
          x.doing=0;x._dur=0;x._doing=null;x._sv=null;x._rv=null;
          if(x===G.me)toast(sv?'尸体被拖走了，搜查中断':(srv?'被拖拽，自救中断':'伤者被拖走了，施救中断'));
        }
      }
      return true;
    }

    function releaseDragBy(a,silent){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||a.drag==null)return false;
      const v=G.agents[a.drag];
      if(v&&v.draggedBy===a.i)v.draggedBy=null;
      a.drag=null;
      a._dragHostile=null; a._dragHostileT=0;
      if(v){
        const bp=bodyPos(v);
        logEvent('drag_end',{actor:a.i,victim:v.i,downed:!!v.downed,
          room:bp?roomIdAt(bp[0],bp[1]):null,
          x:bp?+bp[0].toFixed(1):null,y:bp?+bp[1].toFixed(1):null});
      }
      if(a===G.me&&!G.spectMode){
        G.drag=null;
        const tag=document.getElementById('dragtag'); if(tag)tag.classList.add('hide');
        if(!silent)toast('已放下尸体');
      }
      return true;
    }

    function releaseDrag(silent){ const G=getG(), SND=getSND(), SHOOT_K=getShootK(); return releaseDragBy(G.me,silent); }

    function releaseAllDrags(silent){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      for(const a of G.agents) if(a.drag!=null)releaseDragBy(a,silent);
      G.drag=null;
      const tag=document.getElementById('dragtag'); if(tag)tag.classList.add('hide');
    }
    /* 拖拽声：玩家听感与 AI 听觉分开；每 1.6 秒给 AI 记一次声纹，避免刷屏 */

    function dragSound(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!G||!a||a.drag==null||!a.moving||!a.alive||a.downed)return;
      a._dragSnd=(a._dragSnd||0)+dt;
      if(a._dragSnd<0.72)return;
      a._dragSnd=0;
      const dme=Math.hypot(a.x-G.me.x,a.y-G.me.y);
      if(dme<14)hear(a.x,a.y,'drag',Math.max(0.2,0.7*(1-dme/14)),a===G.me);
      if(dme<14)SND.drag(SND.volAt(a.x,a.y,0.85));
      a._dragAiT=(a._dragAiT||0)+0.72;
      if(a._dragAiT>=1.6){a._dragAiT=0;aiHear('drag',a.x,a.y,8,{actor:a});}
    }
    
    /* AI 目击尸体：靠近 + 视线 → 写入身体证据 → 人类先搜尸 → 再决定是否拉铃。
       不再限制「每晚只开一次会」：同一具尸体在同一夜只能被报道一次（reportNight），
       同一夜多具尸体可以连续开会，跨夜后同一具尸体重新可报。 */

    function aiScanBodies(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a.alive||a.downed||a.detained||G.over)return;
      /* 正在拖尸 / 正按计划"绕一圈再回来报告"时，不让扫描抢先拉铃 */
      if(a.drag!=null||a._reportPlan)return;
      if(!a.mind)mindReset(a);
      if(a._reportT>0){
        a._reportT-=dt;
        if(a._reportT<=0){
          const v=a._reportBody;
          /* 犹豫结束 = 决定要报。**距离判定与拉铃都交给 aiReportApproach**（同一条代码），
             这里不再自己 openMeeting —— 否则"扫描放行 5.8 格、拉铃在另一处"两套口径会再度分叉。 */
          if(v&&bodyPos(v)&&!G.meet&&!G.over&&!bodyReported(v))a._reportGo=v.i;
          else{a._reportBody=null;a._reportGo=null;}
        }
        return;
      }
      a._scanT=(a._scanT||0)+dt;
      if(a._scanT<0.5)return;
      a._scanT=0;
      let best=null,bd=5.4;
      for(const v of G.agents){
        if(v===a)continue;
        /* 已知濒死队友不作为敌人尸体藏匿，交给 alienMateRevive 拉去救 */
        if(v.alive&&v.downed&&isMate(a,v.i))continue;
        const bp=bodyPos(v); if(!bp)continue;
        /* 同一夜每具尸体只能报告一次（2026-11-01 修 bug）：旧代码只拦濒死者，
           真正的死者不拦 —— AI 会反复对同一具尸体拉铃。 */
        if(bodyReported(v))continue;
        if(a._reportSkip&&a._reportSkip[v.i]>evNow())continue;
        const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
        if(d<bd&&aiCanSee(a,bp[0],bp[1],5.4)){bd=d;best=v;}
      }
      if(!best){a._sawBody=null;return;}
      observeBody(a,best);
      /* 人类先搜查取证；任何 AI 看到伤者/尸体上有自己缺的物资都会停下来搜一次。
         濒死者（还活着）也可以被搜走物资——否则异形永远等不到天亮尸体就被清场。 */
      const rescue=a.medkit>0&&best.alive&&best.downed;
      const busySearch=G.agents.some(x=>x!==a&&x._doing==='search'&&x._sv===best.i);
      const wantEvidence=!a.alien&&!best.searched;
      const wantLoot=aiWantsLoot(a,best);
      const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
      if(!rescue&&!busySearch&&!a.drag&&best.draggedBy==null&&bd<sr&&
        a.doing<=0&&!a._fixGo&&!a._lightGo&&(wantEvidence||wantLoot)){
        a.path=null;a.moving=false;
        a.doing=SKSanity.LOOT.aiSearchTime;a._dur=SKSanity.LOOT.aiSearchTime;a._doing='search';a._sv=best.i;
        return;
      }
      if(G.noReport)return;
      if(rescue||!canReportBody(a,best))return;
      a._sawBody=best;
      a._reportT=(a.alien?2.0:1.4)+Math.random()*(a.alien?2.0:1.6);
      a._reportBody=best;
    }
    /* 报告判断（2026-10-30 改版）：
       · 不再限制「每晚只开一次会」，改成「同一具尸体同一夜只报道一次」
         （reportNight 记的是哪一夜；天亮入夜后同一具尸体可以再次拉铃）；
       · 异形会主动报告来拖人类的时间，但要权衡收益与暴露风险；
       · 人类只在有实际线索时报告，已经确定凶手则一定报告。 */
    /* 异形报告的价值（2026-11-02 重做，见 SKSanity.MISLEAD）：
       夜晚会议不再吃夜晚时间 → **"拖时间"这项收益整体作废**。
       报告现在的意义是**误导**：把人类聚到现场、把票压到某个好栽赃的人身上、
       同时把自己摘出去。所以收益项 = 现成的靶子 + 可栽赃的人 − 自己的牵连风险，
       风险项 = 案发现场有人看着 / 刚被看见过，稀缺项 = 额度与场次。 */

    function alienReportWorth(a,v){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const F=SKSanity.MISLEAD;
      /* ① 现成的靶子：已经被人类怀疑起来的人（谁的嫌疑分高，票就往谁身上压） */
      let hot=0,clean=0,selfSus=0;
      for(const w of G.agents){
        if(w===a||!w.alive||w.downed||w.alien)continue;
        /* 读心清零（2026-11-05）：原来扫所有人 mind.sus 取最大值＝读心。
           现在只看**公开指认**：有几个人当众点过他。 */
        const mx=publicHeat(w.i);
        if(mx>=F.hotSus)hot++; else if(mx<=0.12)clean++;
      }
      /* ② 自己的牵连风险：当众指认我的人越多，我出现在案发现场越危险 */
      selfSus=publicHeat(a.i);
      /* ③ 暴露风险：旁边有非队友活人看着时，报告等于把自己放到现场 */
      const wit=peer.watchersAt(a,v.x,v.y,7,a.i).filter(w=>!isMate(a,w.i)).length;
      const risk=wit>=2?F.riskWatch2:(wit===1?F.riskWatch1:1);
      /* ④ 刚被人看见过（25 秒内）就先别抛头露面 */
      const seen=peer.recentWitness(a,25)?F.seenPenalty:1;
      /* ⑤ 每只异形一个固定倾向，避免同一只永远同一套打法 */
      const bias=a._stallBias||1;
      /* ⑥ 稀缺折扣：额度 2 次、每夜 2 场，用一张少一张 */
      const left=Math.max(0,a.reportLeft|0);
      const scarce=left>=2?1:(left===1?0.55:0);
      const meetScarce=nightMeetLeft()<=1?0.7:1;
      const frame=F.base
        +F.hotGain*Math.min(F.hotMax,hot)
        +F.cleanGain*Math.min(F.cleanMax,clean)
        -F.selfRisk*Math.min(1,selfSus);
      return Math.max(0,frame)*risk*seen*bias*scarce*meetScarce;
    }
    /* 贴到报告距离内再拉铃：AI 的"走过去 + 按 R"是同一条代码（2026-11-18）。
       玩家必须走到 MEET.reportR(2.4) 格内按 R（R10.1），旧实现却允许 AI 在 5.8 格外
       隔空拉铃 —— 两边玩的不是同一个游戏。这里补上这一步，并且**不够近就走过去**，
       而不是取消报告，否则等于用"公平"的名义偷偷削弱 AI。
       ⚠ 迈步必须放在这里、不能放进 aiScanBodies：扫描跑在 aiHuman/aiAlien **之后**，
       在扫描里 stepMove 就成了一帧走两次（同 2026-11-03「冷却被减两遍」那次教训）。
       ⚠ 主循环只调一次，所以迈完这一步要**立刻再量一次距离**并当场拉铃 ——
       否则"这一帧走到、下一帧才报"会让只跑单步的夹具与慢帧对局都漏掉拉铃。 */

    function aiReportApproach(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      /* 返回值 = 这一帧是否已被"报告赶路"接管（迈过步或拉过铃）。
         主循环据此跳过 aiHuman/aiAlien，避免两边各自 stepMove 造成一帧走两次
         （2026-11-18 超高速移动修复）。返回 false 时常规 AI 照常跑。 */
      if(a._reportGo==null)return false;
      const v=G.agents[a._reportGo],bp=v?bodyPos(v):null;
      const clear=()=>{a._reportGo=null;a._reportStall=0;
        if(a._reportBody===v)a._reportBody=null;};
      if(!v||!bp){clear();return false;}
      if(bodyReported(v)||G.meet||G.over){clear();return false;}
      if(a.doing>0||a.drag!=null)return false;  /* 站桩 / 拖尸中不抢，交给常规 AI */
      /* 赶路期间常规 AI 被跳过，_pathCD 的递减也一并被跳过 —— 不在这里补上，
         一次 A* 失败就会把冷却永久钉在 1.2，AI 再也算不出路径（2026-11-18 修）。 */
      if(a._pathCD>0)a._pathCD-=dt;
      const near=()=>Math.hypot(bp[0]-a.x,bp[1]-a.y)<=SKSanity.MEET.reportR&&
        losNow(a.x,a.y,bp[0],bp[1]);
      if(!near()){
        const ox=a.x,oy=a.y;
        if(!a.path||!a.path.length)walkTo(a,bp[0],bp[1]);
        stepMove(a,dt,moveSpeed(a));
        if(!near()){
          /* 这一帧一步都没挪动 ⇒ 目标不可达 / 被门挡住。累计 1 秒就放弃这次报告，
             把控制权交还常规 AI；否则"赶路独占"会变成永久卡死（AI 站在原地发呆）。 */
          if(Math.hypot(a.x-ox,a.y-oy)<0.001){
            a._reportStall=(a._reportStall||0)+dt;
            if(a._reportStall>DOOR_SCAN_TIME+1.0){
              (a._reportSkip=a._reportSkip||{})[v.i]=evNow()+8;
              clear();return false;
            }
          }else a._reportStall=0;
          return true;                        /* 还在赶路：独占这一帧的移动 */
        }
      }
      clear();
      /* 额度/场次不够就放弃这次拉铃（报告机会已由 canReportBody 先筛过一遍） */
      if((a.reportLeft|0)<=0||!nightMeetLeft())return true;
      a.reportLeft--;a.reportsUsed=(a.reportsUsed||0)+1;
      markBodyReported(v);G.aiReportUsed=true;
      if(G.simMode&&G.simStats)G.simStats.reportsUsed=(G.simStats.reportsUsed||0)+1;
      openMeeting('night',a,v);
      return true;
    }

    function canReportBody(a,v){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      /* 报告 = 花 1/2 全局额度 + 占 1/2 本夜会议名额（2026-11-02）。
         额度见底就直接不进入"要不要报"的判断 —— 否则 AI 会走 2 秒去拉一个拉不响的铃。 */
      if((a.reportLeft|0)<=0||!nightMeetLeft())return false;
      if(v.alive&&v.downed){
        /* 濒死者不是尸体：人类只有在听到动静/掌握嫌疑时才拉铃，
           否则继续任务，避免 AI 把“发现伤者”变成 30 秒会议。 */
        if(a.alien){
          if(!a._downedMemo)a._downedMemo={};
          if(a._downedMemo[v.i]==null){
            const now=evNow();
            const wits=Object.keys(a.mind.seenBy||{}).filter(k=>{
              const w=G.agents[+k];
              return w&&w.alive&&!w.downed&&now-(a.mind.seenBy[k].t||0)<20;
            });
            a._downedMemo[v.i]=(!wits.length)&&(Math.random()<(SKSanity.MISLEAD.downedRoll||0.15));
          }
          return a._downedMemo[v.i];
        }
        /* 已确定凶手必报；否则只在有实际线索/高警觉时报告，避免空耗夜晚 */
        if(bestKnownTarget(a))return true;
        if(a.mind.alert>=0.4)return true;
        /* 夜间读嫌疑：跨夜存量打 0.7 折（见 susOf） */
        return !!topSus(a,0.45,true);
      }
      /* 尸体：异形按收益/风险算一次，并叠加低频概率门控（压制异形主动报尸频率） */
      if(a.alien){
        if(!a._reportMemo)a._reportMemo={};
        if(a._reportMemo[v.i]==null){
          const worthOk=alienReportWorth(a,v)>=SKSanity.MISLEAD.threshold;
          a._reportMemo[v.i]=worthOk&&(Math.random()<(SKSanity.MISLEAD.reportRoll||0.28));
        }
        return a._reportMemo[v.i];
      }
      return true;
    }

    /* 队友仇恨反制（大义灭亲）：仅当同族/玩家攻击自己产生高仇恨时才按 ≤15% 概率判定（每夜每目标记忆化，防止每帧重摇突破上限） */

    function nearestDowned(a,maxD){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      let best=null,bd=maxD;
      for(const v of G.agents){
        if(v===a||!v.alive||!v.downed)continue;
        /* 不救援已明确判为敌人的目标：人类跳过已确证/准异形，异形跳过攻击过自己的敌对者 */
        if(!a.alien&&a.mind&&((a.mind.known&&a.mind.known[v.i])||almostFoeOf(a,v.i)))continue;
        if(a.alien&&grudgeOf(a,v.i)>0.2)continue;
        const d=Math.hypot(v.x-a.x,v.y-a.y);
        if(d<bd&&aiCanSee(a,v.x,v.y,maxD)){bd=d;best=v;}
      }
      return best;
    }
    /* 谁会去翻尸体/伤者：人类需要证据/物资，异形需要子弹/医疗包/申请单；活着且没倒下的不搜。 */

    function nearestLootBody(a,maxD,any){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      let best=null,bd=maxD;
      for(const v of G.agents){
        if(v===a)continue;
        const bp=bodyPos(v); if(!bp||(v.alive&&!v.downed))continue;
        if(a.alien&&isMate(a,v.i))continue;
        if(v.draggedBy!=null||!bodyHasLoot(v)||(!any&&!aiWantsLoot(a,v)))continue;
        const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
        if(d<bd&&aiCanSee(a,bp[0],bp[1],maxD)){bd=d;best=v;}
      }
      return best;
    }

    function startLootSearch(a,v,dt,any){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!v||!bodyHasLoot(v)||(!any&&!aiWantsLoot(a,v)))return false;
      if(a.alien&&isMate(a,v.i))return false;
      if(v.draggedBy!=null)return false;
      const bp=bodyPos(v); if(!bp)return false;
      if(G.agents.some(x=>x!==a&&x._doing==='search'&&x._sv===v.i))return false;
      if(a.alien&&G.simMode&&G.simStats)G.simStats.alienLootTries++;
      if(a._lootMem)delete a._lootMem[v.i];
      const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
      const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
      if(d<sr){
        a.path=null;a.moving=false;
        a.doing=SKSanity.LOOT.aiSearchTime;a._dur=SKSanity.LOOT.aiSearchTime;a._doing='search';a._sv=v.i;
        return true;
      }
      if(!a.path||!a.path.length)walkTo(a,bp[0],bp[1]);
      if(!a.path||!a.path.length){
        if(a._lootMem)delete a._lootMem[v.i];
        return false;
      }
      stepMove(a,dt,moveSpeed(a));return true;
    }

    function lootRun(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||a.doing>0||a.drag!=null||a._fixGo||a._lightGo)return false;
      const need=(a.bullet|0)<1||(a.medkit|0)<1||(a.qual|0)<2;
      if(!need){
        if(a.alien)return false;
        if((a._lootRollCD||0)>0){a._lootRollCD-=dt;return false;}
        a._lootRollCD=SKSanity.LOOT.aiSearchCD;if(Math.random()>=SKSanity.LOOT.aiSearchChance)return false;
      }
      const v=nearestLootBody(a,12,!need);
      if(v&&startLootSearch(a,v,dt,!need))return true;
      if(!need)return false;
      /* 视野里没有时，回到 30 秒内见过、仍然带自己缺的物资的目标（看到伤者 → 之后绕回收尸）。 */
      const mem=a._lootMem||{};
      let best=null,bd=20;
      for(const k in mem){
        const t=mem[k], v2=G.agents[+k];
        if(!v2||!t||evNow()-t.t>30||!bodyHasLoot(v2)||v2.draggedBy!=null||
          !aiWantsLoot(a,v2)){
          delete mem[k];continue;
        }
        const bp=bodyPos(v2); if(!bp){delete mem[k];continue;}
        const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
        if(d<bd){bd=d;best=v2;}
      }
      return !!(best&&startLootSearch(a,best,dt));
    }
    /* 医疗间复活调度：AI 人类没有医疗包时，会把濒死者拖到医疗间交给医疗无人机。
       该模块不保留跨图坐标静态缓存：medDropSpot / medCenter 每次按当前地图现算，
       SKMaps.onChange 时统一清空藏尸点等房间坐标缓存。 */

    function medbotUsable(){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      return !!(G&&!G.medbotDead&&(G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft)>0);
    }

    function inMedRoom(x,y){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();const r=roomAt(x,y);return !!(r&&r.id==='med');}
    /* 拖拽目标点：无人机固定在医疗间正中央悬停，把人丢进医疗间任意位置它都会飞过来，
       所以目标点就是房间中心，不再追着巡逻中的机器人跑。 */
    function medRoomOf(map){
      /* 优先按语义标签 medbay 解析（兼容切图后的新地图），回退旧版 id==='med' */
      if(global.SKMaps && typeof global.SKMaps.roomByTag==='function'){
        const tagged=global.SKMaps.roomByTag('medbay');
        if(tagged)return tagged;
      }
      const m=map||curMap();
      if(m&&Array.isArray(m.rooms)){
        return m.rooms.find(r=>r.id==='med')||m.rooms.find(r=>Array.isArray(r.tags)&&r.tags.indexOf('med')>=0)||null;
      }
      return null;
    }

    function medDropSpot(){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const b=medbotUsable()?botPos('medbot'):null;
      if(b&&inMedRoom(b.x,b.y))return nearestFree(b.x,b.y);
      /* 每次按当前地图实时计算，不做跨图静态缓存 */
      const mr=medRoomOf(curMap());
      return mr?nearestFree(mr.rect[0]+mr.rect[2]/2,mr.rect[1]+mr.rect[3]/2):null;
    }
    /* 医疗间中心：按当前地图实时解析（切图后不会再返回上一张图的坐标） */
    function medCenter(){
      const mr=medRoomOf(curMap());
      return mr?[mr.rect[0]+mr.rect[2]/2,mr.rect[1]+mr.rect[3]/2]:null;
    }
    /* 切图信号：清空所有房间坐标缓存（藏尸点缓存；医疗点已改为无缓存实时计算） */
    if(global.SKMaps && typeof global.SKMaps.onChange==='function'){
      try{
        global.SKMaps.onChange(function(){ HIDE_SPOTS={}; HIDE_SPOTS_MAP=null; });
      }catch(_e){}
    }
    /* 只要在医疗间里就算到位：无人机会自己飞过来，不再要求贴近机器人 */

    function nearMedBot(v,rad){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!v)return false;
      if(inMedRoom(v.x,v.y))return true;
      const b=botPos('medbot');
      return !!(b&&Math.hypot(v.x-b.x,v.y-b.y)<(rad||4.5));
    }
    /* 故障被别人修好后，正在站桩/赶路的人立即放弃，不浪费剩下的时间 */

    function hideSpotFor(rid){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const cm=curMap();
      if(HIDE_SPOTS_MAP!==cm){HIDE_SPOTS={};HIDE_SPOTS_MAP=cm;}
      if(Object.prototype.hasOwnProperty.call(HIDE_SPOTS,rid))return HIDE_SPOTS[rid];
      const r=(cm.rooms||[]).find(q=>q.id===rid);
      if(!r){HIDE_SPOTS[rid]=null;return null;}
      const [x0,y0,w,h]=r.rect, cx=x0+w/2, cy=y0+h/2;
      let best=null,bestScore=-1e9;
      for(let y=y0+0.7;y<=y0+h-0.7;y+=0.6){
        for(let x=x0+0.7;x<=x0+w-0.7;x+=0.6){
          if(!free(x,y)||!inPoly(x,y,r.poly))continue;
          if((cm.cover||[]).some(c=>x>=c.x-0.3&&x<=c.x+c.w+0.3&&y>=c.y-0.3&&y<=c.y+c.h+0.3))continue;
          if(global.SKCorridorCover&&typeof global.SKCorridorCover.getWalls==='function'){
            const cw=global.SKCorridorCover.getWalls()||[];
            let inCw=false;
            for(let ci=0;ci<cw.length;ci++){
              if(typeof global.SKCorridorCover.pointInWall==='function'&&global.SKCorridorCover.pointInWall(cw[ci],x,y,0.3)){inCw=true;break;}
            }
            if(inCw)continue;
          }
          let score=0,doorD=1e9,pointD=1e9;
          for(const d of (G.doors||[])){
            if(d.x<x0-1||d.x>x0+w+1||d.y<y0-1||d.y>y0+h+1)continue;
            doorD=Math.min(doorD,Math.hypot(x-d.x,y-d.y));
          }
          for(const p of (cm.points||[])){
            if(p.room!==rid)continue;
            pointD=Math.min(pointD,Math.hypot(x-p.x,y-p.y));
          }
          if(doorD<1e9)score+=Math.min(6,doorD)*1.5;
          if(pointD<1e9)score+=Math.min(6,pointD)*1.2;
          score+=Math.min(7,Math.hypot(x-cx,y-cy))*0.5;
          if(score>bestScore){bestScore=score;best=[x,y];}
        }
      }
      HIDE_SPOTS[rid]=best;
      return best;
    }
    /* 藏尸目的地：永远排除医疗间和会议室，并尽量把尸体拖离医疗间——
       越远医疗间分越高，同时每多拖 1 格扣 0.55 分，避免为了藏尸横穿全图。 */
    /* 藏尸目的地：远离医疗间的方向 + 远离活人 + 随机挑选，
       不再每局都把尸体固定拖去仓库（旧实现是纯确定性最高分，仓库离医疗间最远）。 */

    function hideRoomFor(rid,x,y){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const cm=curMap();
      const med=(cm.rooms||[]).find(r=>r.id==='med');
      const mc=med?nearestFree(med.rect[0]+med.rect[2]/2,med.rect[1]+med.rect[3]/2):null;
      const cands=[];
      for(const r of (cm.rooms||[])){
        if(r.id==='med'||r.id==='bridge'||r.id===rid)continue;
        const c=nearestFree(r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2);
        const dBody=Math.hypot(c[0]-x,c[1]-y);
        const dMed=mc?Math.hypot(c[0]-mc[0],c[1]-mc[1]):0;
        let crowd=0,near=1e9;
        for(const a of G.agents){
          if(!a.alive||a.downed||a.detained)continue;
          const dd=Math.hypot(a.x-c[0],a.y-c[1]);
          if(dd<10){crowd++;if(dd<near)near=dd;}
        }
        /* 有人看着的房间优先排除；实在没有空房时才选人少的 */
        const risk=crowd?(crowd*10/(1+near)):0;
        const score=dMed-dBody*0.55-risk*6+Math.random()*7;
        cands.push({id:r.id,score,crowd});
      }
      if(!cands.length)return rid;
      const empty=cands.filter(c=>c.crowd===0);
      const pool=(empty.length?empty:cands).sort((a,b)=>b.score-a.score).slice(0,3);
      return pool[Math.floor(Math.random()*pool.length)].id;
    }
    /* 目击者看到“尸体被拖离医疗间” → 只加嫌疑，不写 known（拖尸人类也会做） */

    function dragAwayNotice(a,v){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!v||v.alive)return;
      logEvent('drag_away',{actor:a.i,victim:v.i,room:roomIdAt(a.x,a.y),
        x:+a.x.toFixed(1),y:+a.y.toFixed(1)});
      for(const w of G.agents){
        if(w===a||w.alien||!w.alive||w.downed||w.detained)continue;
        if(attention(w)!=='online')continue;
        if(Math.hypot(w.x-a.x,w.y-a.y)>6)continue;
        if(!aiCanSee(w,a.x,a.y,6))continue;
        w._dragAwaySeen=w._dragAwaySeen||{};
        const key=a.i+':'+G.night;
        if(w._dragAwaySeen[key])continue;
        w._dragAwaySeen[key]=1;
        const ev={kind:'saw_drag_away',x:a.x,y:a.y,room:roomIdAt(a.x,a.y),
          subj:a.i,victim:v.i,conf:0.85,src:'sight'};
        evPush(w,ev);
        susAdd(w,a.i,(SKSanity.WITNESS&&SKSanity.WITNESS.dragAway!=null)?SKSanity.WITNESS.dragAway:EV_W.saw_drag_away,'saw_drag_away',ev);
        if(w.suspect==null||(w.mind.sus[w.suspect]||0)<0.5)w.suspect=a.i;
      }
    }

    function findHideBody(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      let best=null,bd=3.2;
      for(const v of G.agents){
        if(v===a)continue;
        /* 已知濒死队友不作为敌人尸体藏匿，交给 alienMateRevive 拉去救 */
        if(v.alive&&v.downed&&isMate(a,v.i))continue;
        const bp=bodyPos(v); if(!bp)continue;
        if(v.draggedBy!=null)continue;
        /* 尸体上还有自己缺的物资：先搜尸再藏，别把子弹/医疗包一起埋了 */
        if(aiWantsLoot(a,v))continue;
        const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
        if(d<bd&&aiCanSee(a,bp[0],bp[1],3.6)){bd=d;best=v;}
      }
      return best;
    }

    return {
      draggerOf,
      syncDragOf,
      startDrag,
      releaseDragBy,
      releaseDrag,
      releaseAllDrags,
      dragSound,
      aiScanBodies,
      alienReportWorth,
      aiReportApproach,
      canReportBody,
      nearestDowned,
      nearestLootBody,
      startLootSearch,
      lootRun,
      medbotUsable,
      inMedRoom,
      medDropSpot,
      nearMedBot,
      hideSpotFor,
      hideRoomFor,
      dragAwayNotice,
      findHideBody
    };
  }

  global.SKBodyOps = { create };
})(typeof window !== 'undefined' ? window : globalThis);

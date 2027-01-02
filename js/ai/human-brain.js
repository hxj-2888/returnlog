/* =============================================================
 * SKHumanBrain · AI 人类专属大脑
 * 职责：幽灵 / 濒死 / 人类夜间主循环（任务、修电、救援、反击）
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

    const grudgeOf = (a, i) => ((a && a.mind && a.mind.grudge && a.mind.grudge[i]) || 0);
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
    function aiGhost(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      /* 2026-11-07 用户裁定：解除「异形幽灵不做事」的硬编码。
         异形幽灵获得一次**正统破坏技能**：全局仅限发动一次，必定发动（除非游戏结束）。
         破坏走 damageRoom 的 ghost 模式 —— 故障是真实的（G.dmg / 警报 / 声音 /
         统计都照常），但幽灵不可被活人看见，所以不写目击证据。
         发动之后不再原地待机，而是和人类幽灵一样在船里游荡。 */
      if(a.alien){
        if(!G.over&&!G.meet&&!G.alienGhostSabUsed){
          const rooms=M.rooms.filter(r=>!_isBridgeRoom(r.id)&&sabRoomOk(r.id));
          if(rooms.length){
            const r=rooms[Math.floor(Math.random()*rooms.length)];
            if(damageRoom(a,r.id,null,true)){
              G.alienGhostSabUsed=true;
              if(G.simStats)G.simStats.ghostSabotages=(G.simStats.ghostSabotages||0)+1;
            }
          }
        }
        /* 解除硬编码：破坏之后继续游荡，不再 a.moving=false;return */
        if(a._pathCD>0)a._pathCD-=dt;
        if(!a.path||!a.path.length){
          const r=M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const p=randIn(r); a.path=[[p[0],p[1]]];
        }
        if(a.path)stepMove(a,dt,2.4);
        return;
      }
      if(a._pathCD>0)a._pathCD-=dt;
      if(a.doing>0){
        if(outBlocksDoing(a)){a.doing=0;a._doing=null;a._taskPt=null;a.path=null;return;}
        a.doing-=dt;if(a.doing<=0)finishDoing(a);return;
      }
      if((a.ghostPts||0)<GHOST_TASK_CAP&&a.tIdx<a.tasks.length){
        const p=M.points[a.tasks[a.tIdx]];
        if(p){
          if(Math.hypot(p.x-a.x,p.y-a.y)<2.8){
            if(ghostTaskAllowed(a,p)){startTask(a,p,true);return;}
          }else{
            if(!a.path||!a.path.length)walkTo(a,p.x,p.y);
            stepMove(a,dt,6.5);return;
          }
        }
      }
      /* 修复额度耗尽（或任务做完）→ 游荡：换个舱室继续飘（幽灵是 2.4 米/秒的慢速巡游） */
      if(!a.path||!a.path.length){
        const r=M.rooms[Math.floor(Math.random()*M.rooms.length)];
        const p=randIn(r); a.path=[[p[0],p[1]]];
      }
      if(a.path) stepMove(a,dt,2.4);
    }

    /* AI 濒死态处理（2026-12-14）：拥有医疗包且未被拖拽时自动触发 10 秒自救；
       被拘留或被拖拽时无法自救且立即打断进行中的自救。 */

    function aiDowned(a,dt){ const G=getG();
      if(!a||!a.alive||!a.downed||G.meet||G.over)return;
      if(a.detained||a.draggedBy!=null||(a.medkit|0)<=0){
        if(a._doing==='selfRevive'){
          a.doing=0;a._dur=0;a._doing=null;a._rv=null;
        }
        return;
      }
      if(a._doing==='selfRevive'&&a.doing>0){
        a.doing-=dt;
        if(a.doing<=0)finishDoing(a);
        return;
      }
      if(a.medkit>0){
        a.path=null;a.moving=false;
        const dur=SKSanity.STAND.selfRevive;
        a.doing=dur;a._dur=dur;a._doing='selfRevive';a._rv=a;
      }
    }

    /* 判定某名濒死单位对 AI 而言是否属于高敌对/高嫌疑/确证敌对目标 */

    function isHostileDowned(a,v){
      if(!a||!v||v===a||!v.alive||!v.downed)return false;
      const SP=SKSanity.SUPPLY;
      if(!a.alien){
        if(a.mind&&a.mind.knownHuman&&a.mind.knownHuman[v.i])return false;
        if(almostFriendOf(a,v.i))return false;
        if(a.mind&&a.mind.known&&a.mind.known[v.i])return true;
        if(almostFoeOf(a,v.i))return true;
        if(v.killedBy===a.i||a.suspect===v.i)return true;
        return hostileProb(a,v)>=SP.interruptSus;
      }
      if(isMate(a,v.i)&&grudgeOf(a,v.i)<=SP.interruptGrudge&&!peer.mateBetrayKillAllowed(a,v))return false;
      if(v.killedBy===a.i||(v.bullet|0)>0)return true;
      if(grudgeOf(a,v.i)>=SP.interruptGrudge)return true;
      return hostileProb(a,v)>=SP.interruptSus;
    }

    /* AI 故意打断高敌对单位自救：发现其正在自救时主动走近并拖拽打断 */

    function interruptHostileSelfRevive(a,dt){ const G=getG();
      if(!a||!a.alive||a.downed||a.detained||a.doing>0||a.drag!=null)return false;
      const SP=SKSanity.SUPPLY;
      const maxR=SP.interruptRange||10;
      let best=null, bd=maxR;
      for(const v of G.agents){
        if(!v||v===a||!v.alive||!v.downed||v._doing!=='selfRevive'||v.draggedBy!=null)continue;
        if(a._interruptCD&&a._interruptCD[v.i]>evNow())continue;
        if(!isHostileDowned(a,v))continue;
        const d=Math.hypot(v.x-a.x,v.y-a.y);
        if(d<bd&&aiCanSee(a,v.x,v.y,maxR)){bd=d;best=v;}
      }
      if(!best)return false;
      if(bd<1.9){
        if(peer.startDrag(a,best)){
          a._dragHostile=best.i;
          a._dragHostileT=SP.interruptDragT||3.0;
          const away=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          if(away)walkTo(a,away[0],away[1]);
          return true;
        }
        return false;
      }
      if(!a.path||!a.path.length)walkTo(a,best.x,best.y);
      stepMove(a,dt,moveSpeed(a));
      return true;
    }

    /* 拖拽：玩家与 AI 共用同一套双向标记；尸体跟在拖拽者身后 0.62 米。
       被救活 / 放下 / 会议 / 死亡 / 拘留时自动松手。 */

    function dropStaleFix(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a)return;
      if(a._doing==='fix'&&(!a._fix||G.dmg.indexOf(a._fix)<0)){
        a._doing=null;a._fix=null;a.doing=0;
        if(a===G.me)toast('故障已被队友修好，停止维修');
      }
      if(a._fixGo&&G.dmg.indexOf(a._fixGo)<0){
        a._fixGo=null;
        if(a.path&&a.doing<=0){a.path=null;a.moving=false;}
      }
    }
    /* 正在修任务时，已确证的异形在视野内快速靠近，且赶不上修完 → 弃修逃跑 */

    function aiHuman(a,dt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(G.meet||G.over)return;
      if(a.detained)return;
      if(a._pathCD>0)a._pathCD-=dt;
      const rifleMode=!!(peer.isRifleMode&&peer.isRifleMode());
      if(rifleMode){
        if((a._aiFireCD||0)>0)a._aiFireCD=Math.max(0,a._aiFireCD-dt);
        if(peer.tickEconDecision)peer.tickEconDecision(a,dt);
      }
      dropStaleFix(a);
      if(a.doing>0&&(a._doing==='task'||a._doing==='fix'||a._doing==='revive')){
        const th=(a._doing==='task'?(peer.taskThreat(a,a.doing)||peer.gunThreatFrom(a)):peer.gunThreatFrom(a));
        if(th){peer.dodgeOrFlee(a,dt,th);return;}
        const ct=peer.chaseThreat(a);
        const thr=(a._doing==='fix')?8.5:((a._doing==='revive')?7.8:6.0);
        if(ct&&ct.u>thr&&Math.random()<Math.min(0.85,(ct.u-thr)*0.22*dt*10)){
          peer.dodgeOrFlee(a,dt,ct.t);return;
        }
        /* 听到有人靠近也中断任务（与 taskThreat 区别：那条要认出+看见，这条只读脚步声） */
        if(a._doing==='task'&&a.mind&&a.mind.noise&&evNow()-a.mind.noise.t<2.5){
          const nz=a.mind.noise;
          if(Math.hypot(nz.x-a.x,nz.y-a.y)<7&&
            Math.random()<SKSanity.TASK_ABORT.hearRate*dt){
            peer.fleeTask(a,null);
            if(G.simMode&&G.simStats)G.simStats.taskAborts=(G.simStats.taskAborts||0)+1;
            return;
          }
        }
      }
      peer.updatePursuitPanic(a,dt);
      /* 手雷/爆炸预警优先：附近 6.2 米内有手雷或爆炸物时，优先缩到 4.5 米内走廊掩体背离侧吃 70% 爆炸减伤 */
      const blastTh=peer.nearbyBlastThreat?peer.nearbyBlastThreat(a):null;
      if(blastTh){
        const cov=peer.findTacticalCoverSpot?peer.findTacticalCoverSpot(a,blastTh,4.5):null;
        if(cov&&Math.hypot(cov[0]-a.x,cov[1]-a.y)>0.45){
          peer.repathToTarget(a,dt,cov[0],cov[1],'blastcov',0.5);
          peer.stepMoveSafe(a,dt,moveSpeed(a),cov[0],cov[1]);
          return;
        }
      }
      /* 残血、换弹或无弹被追击时，优先缩到 4.5 米内走廊掩体后方卡住对方弹道 */
      const lowHp=(a.hp!=null&&a.maxHp&&a.hp/a.maxHp<0.45);
      const isReloading=rifleMode&&(a._rifleReloadT||0)>0;
      const noAmmoNow=rifleMode?!(peer.canShootWeapon&&peer.canShootWeapon(a)):(a.bullet<=0);
      if((lowHp||isReloading||noAmmoNow)&&!a._fleeT){
        const thCov=peer.gunThreatFrom(a)||((peer.chaseThreat(a)||{}).t);
        if(thCov){
          if(isReloading&&peer.prepareRifleEngage){
            const wsCov=peer.prepareRifleEngage(a,0,thCov,Math.hypot(thCov.x-a.x,thCov.y-a.y));
            if(wsCov.needsCover&&peer.seekCoverForReload&&peer.seekCoverForReload(a,dt,thCov))return;
          }else{
            const cov=peer.findTacticalCoverSpot?peer.findTacticalCoverSpot(a,thCov,4.5):null;
            if(cov&&Math.hypot(cov[0]-a.x,cov[1]-a.y)>0.5){
              peer.repathToTarget(a,dt,cov[0],cov[1],'tactcov:'+thCov.i,0.6);
              peer.stepMoveSafe(a,dt,moveSpeed(a),cov[0],cov[1]);
              return;
            }
          }
        }
      }
      if((rifleMode?(peer.canShootWeapon&&peer.canShootWeapon(a)):(a.bullet>0))&&peer.pursuitPanicShot(a,dt))return;
      if(a._fleeT>0){
        a._fleeT-=dt;
        if(peer.gunDodgeStep(a,dt))return;
        if(!a.path||!a.path.length){
          const q=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          walkTo(a,q[0],q[1]);
        }
        if(a.path&&a.path.length)peer.stepMoveSafe(a,dt,moveSpeed(a));
        return;
      }
      if(a.doing>0){
        if(a._doing==='revive'){
          const rv=a._rv;
          if(!rv||!rv.alive||!rv.downed||rv.draggedBy!=null){a.doing=0;a._doing=null;a._rv=null;}
        }
        if(a.doing>0&&(a._doing==='ammo'||a._doing==='med')&&supplyCoolLeft(a._doing)>0){
          a.doing=0;a._doing=null;
        }
        if(a._doing==='search'){
          const b=a._sv!=null?G.agents[a._sv]:null, bp=b?bodyPos(b):null;
          const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
          if(!b||!bp||Math.hypot(bp[0]-a.x,bp[1]-a.y)>sr){a.doing=0;a._doing=null;a._sv=null;}
        }
        if(a.doing>0&&outBlocksDoing(a)){a.doing=0;a._doing=null;a._taskPt=null;a.path=null;}
        if(a.doing>0){a.doing-=dt;if(a.doing<=0)finishDoing(a);return;}
      }
      if(a._rest>0){a._rest-=dt;peer.aiIdleRoam(a,dt);return;}
      /* 开局先各自散开、错峰开工，立即移动不原地罚站 */
      if(a._delay>0){
        a._delay-=dt;
        if(!a.path||!a.path.length){
          const r=G.terminator?(roomAt(a.x,a.y)||M.rooms[0]):M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const p=randIn(r); walkTo(a,p[0],p[1]);
        }
        if(a.path&&a.path.length) stepMove(a,dt,moveSpeed(a));
        return;
      }
      /* 正在故意拖离打断自救的高敌对目标：拖离一段距离/时间后松手，不送去医疗间 */
      if(a.drag!=null&&a._dragHostile!=null&&a.drag===a._dragHostile){
        const v=G.agents[a.drag];
        a._dragHostileT=(a._dragHostileT||0)-dt;
        if(!v||!v.alive||!v.downed||a._dragHostileT<=0){
          peer.releaseDragBy(a,true);a._rest=0.2;peer.aiIdleRoam(a,dt);return;
        }
        if(!a.path||!a.path.length){
          const away=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          if(away)walkTo(a,away[0],away[1]);
        }
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        return;
      }
      /* 已经在拖人：人进了医疗间就松手（无人机会自己飞过来）；高威胁追逐概率打断拖拽逃命；拖拽中状态失效就松手 */
      /* 发现高敌对单位正在自救且周围安全 → 主动拖拽打断其自救 */
      if(a.drag==null&&interruptHostileSelfRevive(a,dt))return true;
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
        const ctDrag=peer.chaseThreat(a);
        if(ctDrag&&ctDrag.u>9.0&&Math.random()<Math.min(0.75,(ctDrag.u-9.0)*0.20*dt*10)){
          peer.dodgeOrFlee(a,dt,ctDrag.t);return;
        }
        const v=G.agents[a.drag];
        if(!v||!v.alive||!v.downed){peer.releaseDragBy(a,true);}
        else if(!peer.medbotUsable()){peer.releaseDragBy(a,true);a._rest=0.2;peer.aiIdleRoam(a,dt);return;}
        else if(peer.nearMedBot(v)){peer.releaseDragBy(a,true);a._rest=0.2;peer.aiIdleRoam(a,dt);return;}
        else{
          const m=peer.medDropSpot();
          if(Math.hypot(a.x-m[0],a.y-m[1])<1.4){
            peer.releaseDragBy(a,true);a._rest=0.2;peer.aiIdleRoam(a,dt);return;
          }
          if(!a.path||!a.path.length){const c0=a._pathCD||0;walkTo(a,m[0],m[1]);if(!a.path&&(a._pathCD||0)>c0){peer.releaseDragBy(a,true);a._rest=0.2;peer.aiIdleRoam(a,dt);return;}}
          stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 突然回头：人类带枪也会猛地转身（只打自己已经敢开枪的人） */
      if(peer.turnBack(a,dt))return;
      /* 医疗包优先救人：濒死者拖到天亮会失血而死，赶路途中经过也会主动停下按 F */
      if(a.medkit>0){
        const v=peer.nearestDowned(a,7.5);
        const busy=v&&(v.draggedBy!=null||isHostileDowned(a,v)||G.agents.some(x=>x!==a&&x._doing==='revive'&&x._rv===v));
        if(v&&!busy){
          if(Math.hypot(v.x-a.x,v.y-a.y)<1.7){
            a.doing=SKSanity.STAND.revive;a._dur=SKSanity.STAND.revive;a._doing='revive';a._rv=v;a.path=null;
            setAct(a,'heal',0.6,{ang:0});
          }else{peer.repathToTarget(a,dt,v.x,v.y,'rev:'+v.i,0.8);stepMove(a,dt,moveSpeed(a));}
          return;
        }
      }
      /* 有枪：**确证异形优先**（2026-11-20 终结者明牌后尤其重要）。
         旧写法只从 suspect / bestSusTarget 选靶，明牌写了 known 却没人读 ——
         人类明明知道谁是异形，仍然不对他开枪。现在 known 直接排第一。 */
      peer.updatePursuitPanic(a,dt);
      const canUseGun=rifleMode?((peer.canShootWeapon&&peer.canShootWeapon(a))||((a._rifleReserve|0)>0)||((a._rifleReloadT||0)>0)):(a.bullet>0);
      if((rifleMode?(peer.canShootWeapon&&peer.canShootWeapon(a)):(a.bullet>0))&&peer.pursuitPanicShot(a,dt))return;
      if(canUseGun){
        let si=a.suspect;
        /* 明牌后才把 known 直接排第一（2026-11-20）：平时人类即使"确证"过，
           也仍走原来的 suspect / 门槛链 —— 全局无条件追 known 会把人类胜率
           从 ~58% 抬到 90%+（100 局实测），那不是修 bug，是改平衡。 */
        const kn0=G.revealAll?bestKnownTarget(a):null;
        if(kn0)si=kn0.i;
        if(si!=null){
          const s=G.agents[si];
          if(!s||s===a||!s.alive||s.downed){a.suspect=null;si=null;}
          /* 明牌人类队友：不选、不开枪（情绪/旧 suspect 都不能推动打队友） */
          else if(a.mind&&a.mind.knownHuman&&a.mind.knownHuman[si]){a.suspect=null;si=null;}
        }
        if(si==null){
          /* 开枪门槛随性格：激进 0.36 就敢打，谨慎要 0.60（中性 0.50）。
             2026-11-01：再叠准-确证 —— 对「基本确定是异形」的人门槛 ×0.7，
             对「基本是好人」的人 ×1.4（更舍不得开枪）；夜间读取存量嫌疑再打 0.7 折。 */
          let thr=SKTrait.C.shootSus(a);
          const af=bestAlmostTarget(a);
          if(af)thr*=SKSanity.ALMOST.foeShootMul;
          let bs=bestSusTarget(a,thr,true);
          if(bs&&almostFriendOf(a,bs.i))bs=null;
          if(!bs)bs=affordableAlmostShot(a,thr);
          if(bs)si=bs.i;
        }
        if(si!=null){
          const s=G.agents[si];
          const kn=bestKnownTarget(a);
          const sure=!!(kn&&kn.i===si);
          /* 射程不再分"有没有确证"（那是**意愿**，不是能力）：与玩家同一个 SHOT.range。
             有确证只是更愿意追更远的路去开枪（chaseR）。 */
          const SH=SKSanity.SHOT;
          const shootR=SH.range, chaseR=(G.terminator&&sure)?1e9:(sure?SH.chaseKnown:SH.chaseSus);
          const d=Math.hypot(s.x-a.x,s.y-a.y);
          if(rifleMode&&peer.prepareRifleEngage){
            const ws=peer.prepareRifleEngage(a,0,s,d);
            if(ws.needsCover){
              if(peer.seekCoverForReload&&peer.seekCoverForReload(a,dt,s))return;
            }
            if(ws.canFire&&d<=shootR&&losNow(a.x,a.y,s.x,s.y)){
              const blocked=_shotBlocked(a.x,a.y,s.x,s.y);
              if(global.SKBotBase&&typeof global.SKBotBase.tickCoverCombat==='function'){
                /* 接入四级掩体母底：low/knee 贴背架枪、high/glass 三态探头缩回，严禁隔玻璃空射 */
                const covRes=global.SKBotBase.tickCoverCombat(_coverCtx,a,dt,s,{maxDist:5.0,preferHalfCover:true,allowRetreat:false});
                if(!blocked&&covRes.canShoot&&a._covPhase!=='duck'){
                  if(!covRes.handled)a.path=null;
                  a._aimAng=Math.atan2(s.y-a.y,s.x-a.x);
                  if((a._aiFireCD||0)<=0){
                    if(fireShot(a,s))a._aiFireCD=ws.fireInterval;
                  }
                  return;
                }
                if(covRes.handled)return;
                if(blocked){
                  const pk=peer.computePeekSpot?peer.computePeekSpot(a,s.x,s.y):null;
                  if(pk){
                    peer.repathToTarget(a,dt,pk.x,pk.y,'peek:'+si,0.35);
                    peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);
                  }
                  return;
                }
              }else if(blocked){
                /* 弹道被走廊 OBB 掩体或实体掩体挡住：立即停火侧移探头，绝不对墙打空 20 发弹匣 */
                const pk=peer.computePeekSpot?peer.computePeekSpot(a,s.x,s.y):null;
                if(pk){
                  peer.repathToTarget(a,dt,pk.x,pk.y,'peek:'+si,0.35);
                  peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);
                  return;
                }
              }else{
                a.path=null;a._aimAng=Math.atan2(s.y-a.y,s.x-a.x);
                if((a._aiFireCD||0)<=0){
                  if(fireShot(a,s))a._aiFireCD=ws.fireInterval;
                }
                return;
              }
            }
          }else if(d<=shootR&&losNow(a.x,a.y,s.x,s.y)){
            const blocked=_shotBlocked(a.x,a.y,s.x,s.y);
            if(global.SKBotBase&&typeof global.SKBotBase.tickCoverCombat==='function'){
              const covRes=global.SKBotBase.tickCoverCombat(_coverCtx,a,dt,s,{maxDist:5.0,preferHalfCover:true,allowRetreat:false});
              if(!blocked&&covRes.canShoot&&a._covPhase!=='duck'){
                if(!covRes.handled)a.path=null;
                a._aimAng=Math.atan2(s.y-a.y,s.x-a.x);
                if(fireShot(a,s))a._rest=0.2;
                return;
              }
              if(covRes.handled)return;
              if(blocked){
                const pk=peer.computePeekSpot?peer.computePeekSpot(a,s.x,s.y):null;
                if(pk){
                  peer.repathToTarget(a,dt,pk.x,pk.y,'peek:'+si,0.35);
                  peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);
                }
                return;
              }
            }else if(blocked){
              /* 弹道被走廊 OBB 掩体或实体掩体挡住：禁止对墙空射，先向掩体开放通道侧探头 0.85~1.4 米 */
              const pk=peer.computePeekSpot?peer.computePeekSpot(a,s.x,s.y):null;
              if(pk){
                peer.repathToTarget(a,dt,pk.x,pk.y,'peek:'+si,0.35);
                peer.stepMoveSafe(a,dt,moveSpeed(a),pk.x,pk.y);
                return;
              }
            }else{
              a.path=null;a._aimAng=Math.atan2(s.y-a.y,s.x-a.x);
              if(fireShot(a,s))a._rest=0.2;
              return;
            }
          }
          if(peer.gunDodgeStep(a,dt))return;
          if(d<chaseR){
            if(a._shootFor!==si){a.path=null;a._pathCD=0;a._shootFor=si;}
            peer.repathToTarget(a,dt,s.x,s.y,'shoot:'+si,0.8);
            peer.stepMoveSafe(a,dt,moveSpeed(a),s.x,s.y);return;
          }
        }else{
          a._shootFor=null;
          /* 脱战整理武器：步枪有弹自动切回主步枪，空弹匣且有备弹则自动换弹 */
          if(rifleMode&&peer.prepareRifleEngage)peer.prepareRifleEngage(a,0,null,1e9);
        }
      }else{
        a._shootFor=null;
        /* 步枪与手枪全空且积分 < 50：优先去拾取地上掉落的子弹包，或安全贴近近战周旋 */
        if(rifleMode&&peer.seekAmmoOrMeleeFallback){
          const fbRes=peer.seekAmmoOrMeleeFallback(a,dt,null);
          if(fbRes)return;
        }
      }
      if(peer.gunDodgeStep(a,dt))return;
      /* 发现高敌对/高嫌疑/确证敌对单位正在自救 → 主动走近拖拽打断 */
      if(interruptHostileSelfRevive(a,dt))return;
      /* 没有医疗包但医疗无人机可用：把视线内的濒死者拖进医疗间，交给机器人复活。
         只排除"自己刚开枪打倒的人"及高敌对目标，避免救活敌人。 */
      if(a.medkit<1&&peer.medbotUsable()){
        const v=peer.nearestDowned(a,8.5);
        if(v&&v.draggedBy==null&&v.killedBy!==a.i&&!isHostileDowned(a,v)&&!peer.inMedRoom(v.x,v.y)){
          if(Math.hypot(v.x-a.x,v.y-a.y)<1.9){
            peer.startDrag(a,v);
            const m=peer.medDropSpot();
            if(!a.path||!a.path.length)walkTo(a,m[0],m[1]);
            stepMove(a,dt,moveSpeed(a));return;
          }
          peer.repathToTarget(a,dt,v.x,v.y,'dragv:'+v.i,0.8);stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 全船断电：先让 1 名人类 AI 去合闸；断电视野差，优先级高于零散任务。
         合闸人一旦被指定就不再抢故障，避免两个目标来回切换。 */
      if(G.lightState===2){
        const br=M.facility.find(f=>f.kind==='breaker');
        if(br){
          if(!a._lightGo){
            const crew=G.agents.filter(x=>x!==a&&x._lightGo&&x.alive&&!x.downed).length;
            if(crew<1)a._lightGo=true;
          }
          if(a._lightGo){
            if(Math.hypot(br.x-a.x,br.y-a.y)<BREAKER_USE_R){
              /* 2026-11-03 用户裁定"AI 与玩家数值完全一致"：合闸站桩改走**同一个**
                 breakerOnTime()（断电当夜 4.5 秒）。旧代码硬写 3 秒，AI 比玩家快 1.5 秒复电。 */
              a.path=null;a.moving=false;a.doing=breakerOnTime();
              a._dur=a.doing;a._doing='breaker';return;
            }
            if(!a.path||!a.path.length)walkTo(a,br.x,br.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }
      }else if(a._lightGo)a._lightGo=false;
      /* 故障抢修（2026-11-01 去名额制）：不再限制"一座故障最多 2 名响应"——
         每个人都可以参与修破坏，最近的人先到先修，后来的一起修（finishFix 会
         让所有人同时松手）。锁定后不被脚步声/任务点打断，避免踱步。 */
      if(!G.dmg.length)a._fixWait=null;
      if(G.dmg.length){
        if(a._fixGo&&G.dmg.indexOf(a._fixGo)<0)a._fixGo=null;
        if(!a._fixGo){
          /* 故障刚出现不立刻折返：手上有事先收尾（FIX_REACT×0.6~1.4），避免全船同秒掉头 */
          if(a._fixWait==null){
            const busy=a.doing>0||a.drag!=null||!!(a.path&&a.path.length&&a._taskPt!=null);
            a._fixWait=busy?(G.playT||0)+SKTeam.FIX_REACT*(0.6+Math.random()*0.8):0;
          }
          if((G.playT||0)<a._fixWait){ /* 反应期：继续走跟踪/任务分支 */ }
          else {
          let best=null,bd=1e9;
          for(const d of G.dmg){
            /* 同一故障超过 FIX_CREW_CAP 人在赶/在修，边际收益为负，自己去做任务（防踩踏） */
            const crew=G.agents.filter(x=>x!==a&&((x._doing==='fix'&&x._fix===d)||x._fixGo===d)).length;
            if(crew>=SKTeam.FIX_CREW_CAP)continue;
            /* 正在修的人若我判断大概率是人类就不抢（读自己的 identityAxis.h，不读真值） */
            if(crew>0){
              let trust=0;
              for(const x of G.agents){
                if(x===a||!x.alive)continue;
                if((x._doing==='fix'&&x._fix===d)||x._fixGo===d)
                  trust=Math.max(trust,identityAxis(a,x).h);
              }
              if(trust>=SKTeam.FIX_TRUST_SKIP)continue;
            }
            const dd=Math.hypot(d.x-a.x,d.y-a.y);
            if(dd<bd){bd=dd;best=d;}
          }
          if(best){a._fixWait=null;if(best!==a._fixGo){a._fixGo=best;a.path=null;}}
          }
        }
        if(a._fixGo){
          const d=a._fixGo;
          if(Math.hypot(d.x-a.x,d.y-a.y)<1.5){startFix(a,d);return;}
          if(!a.path||!a.path.length)walkTo(a,d.x,d.y);
          stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 人类 AI 跟踪（R11.9/R20.3）：与故障解耦，无故障也能取证。小概率启用(stalkRate×dt)，
         复用同一份 HUNT；只观察不攻击。跟丢同异形索敌：看得见追实时并记格，看不见追格(memorySec)。 */
        if(a._stalkT>0){
          a._stalkT-=dt;
          const st=(a._stalkTarget!=null)?G.agents[a._stalkTarget]:null;
          if(!st||!st.alive||st.downed||st.detained||st===a){
            a._stalkT=0;a._stalkTarget=null;a._stalkPos=null;a._stalkCD=SKSanity.HUNT.stalkGap;
          }else{
            /* 同异形索敌(R11.9 共用 memorySec)：看得见追实时刷快照，看不见追快照，
               到点没看见/超时才算跟丢；只观察不攻击 */
            const seen=aiCanSee(a,st.x,st.y),H=SKSanity.HUNT;
            let sx=st.x,sy=st.y;
            if(seen)a._stalkPos={x:sx,y:sy,t:evNow()};
            else if(a._stalkPos&&evNow()-a._stalkPos.t<=H.memorySec){sx=a._stalkPos.x;sy=a._stalkPos.y;}
            else {a._stalkT=0;a._stalkTarget=null;a._stalkPos=null;a._stalkCD=H.stalkGap;}
            if(a._stalkT>0&&!seen&&Math.hypot(sx-a.x,sy-a.y)<1.2){
              a._stalkT=0;a._stalkTarget=null;a._stalkPos=null;a._stalkCD=H.stalkGap;   /* 到点没看见⇒线索用完 */
            }
            if(a._stalkT>0){
              /* 保持 4.5~6.5 米随行观察距离，不原地木桩站定 */
              const sd=Math.hypot(sx-a.x,sy-a.y);
              if(sd>5.5&&(!a.path||!a.path.length))walkTo(a,sx,sy);
              else if(!a.path||!a.path.length){
                const ang=Math.atan2(a.y-sy,a.x-sx)+(Math.random()-0.5)*1.2;
                const bx=sx+Math.cos(ang)*5.2,by=sy+Math.sin(ang)*5.2;
                if(free(bx,by))walkTo(a,bx,by);
              }
              stepMove(a,dt,moveSpeed(a));return;
            }
          }
        }
        if(a._stalkCD>0)a._stalkCD-=dt;
        if(a._stalkCD<=0&&Math.random()<SKSanity.HUNT.stalkRate*dt){
          const H=SKSanity.HUNT;
          let best=null,bs=0;
          for(const h of G.agents){
            if(h===a||!h.alive||h.downed||h.detained)continue;
            /* 权重=个人信任分负端 + 扰动（2026-11-20 两轴合并：不再把 cred 负端
               单独拆出来加一次，避免同一条 T 被重复计权） */
            const s=beliefOf(a,h.i)+Math.random()*H.jitter*0.02;
            if(s>bs){bs=s;best=h;}
          }
          if(best&&bs>=H.stalkMin){
            a._stalkTarget=best.i;a._stalkT=H.stalkSec;a._stalkCD=H.stalkGap;
            return;
          }
        }
      /* 2026-11-19：小幅提高做任务的欲望 —— 手上还有活时，三成半的概率不绕去翻尸 / 看热闹 */
      const sideSkip=a.tIdx<a.tasks.length&&Math.random()<SKSanity.TASK_FOCUS.skipSide;
      /* 尸体上有自己缺的子弹/医疗包/申请单 → 主动去翻尸（人类同样会搜尸取证） */
      if(!sideSkip&&peer.lootRun(a,dt))return;
      /* 人类跟踪（2026-11-21）：与搜尸同级，低概率起意、只在任务间隙 */
      if(!sideSkip&&peer.stalkRun(a,dt))return;
      /* 听到尖叫/枪声/刀声：高警觉且手头没有更急的事时，去现场看一眼 */
      if(!sideSkip&&a.mind&&a.mind.alert>=0.7&&a.mind.noise&&!a._look){
        const n=a.mind.noise;
        if(evNow()-n.t<8&&Math.hypot(n.x-a.x,n.y-a.y)>3){
          a._look={x:n.x,y:n.y,t:evNow()};
          walkTo(a,n.x,n.y);
        }else{a.mind.alert=0;a.mind.noise=null;}
      }
      if(a._look){
        /* look 点不可走（0,0 占位噪声）就地作废：拿它 walkTo 必然失败，人会杵到 10 秒超时 */
        if(Math.hypot(a._look.x-a.x,a._look.y-a.y)<3||evNow()-a._look.t>10||!free(a._look.x,a._look.y)){
          a._look=null;a.mind.alert=Math.max(0,a.mind.alert-0.5);a.mind.noise=null;
        }else{
          if(!a.path||!a.path.length)walkTo(a,a._look.x,a._look.y);
          stepMove(a,dt,moveSpeed(a));return;
        }
      }
      if(a.path&&a.path.length){ peer.stepMoveSafe(a,dt,moveSpeed(a)); return; }
      /* 物资申请单必须回中央会议室圆桌领取（站桩 SUPPLY_QUAL_TIME 秒，满 2 张上限时先用再领） */
      if(a.qualPending>0&&(a.qual||0)<2){
        const qd=roundTableClaimSpot();
        if(qd){
          if(Math.hypot(qd.x-a.x,qd.y-a.y)<1.8){
            a.path=null;a.moving=false;
            a.doing=SUPPLY_QUAL_TIME;a._dur=SUPPLY_QUAL_TIME;a._doing='qual';return;
          }
          walkTo(a,qd.x,qd.y);stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 已经站在专用补给点：消耗申请单换物资（尊重补给箱冷却） */
      const spNear=nearSupply(a);
      if(spNear&&a.qual>0&&supplyCoolLeft(spNear.item)<=0){
        if(spNear.item==='ammo'&&a.bullet<1){a.path=null;a.moving=false;a.doing=SUPPLY_AMMO_TIME;a._dur=SUPPLY_AMMO_TIME;a._doing='ammo';return;}
        if(spNear.item==='med'&&a.medkit<1){a.path=null;a.moving=false;a.doing=SUPPLY_MED_TIME;a._dur=SUPPLY_MED_TIME;a._doing='med';return;}
      }
      /* 有申请单且确实需要（目击凶手缺弹 / 有人濒死缺包）→ 主动去对应补给点 */
      const need=supplyTargetFor(a);
      if(need){
        const sp=supplyPoints().find(q=>q.item===need);
        if(sp){
          if(Math.hypot(sp.x-a.x,sp.y-a.y)<1.7){
            a.path=null;a.moving=false;
            if(need==='ammo'){a.doing=SUPPLY_AMMO_TIME;a._dur=SUPPLY_AMMO_TIME;a._doing='ammo';}
            else{a.doing=SUPPLY_MED_TIME;a._dur=SUPPLY_MED_TIME;a._doing='med';}
            return;
          }
          walkTo(a,sp.x,sp.y);stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 任务全做完：不再原地呆站（2026-10-31），改去干别的有用的事 */
      if(a.tIdx>=a.tasks.length){ peer.aiIdleRoam(a,dt); return; }
      /* 听从安排（2026-11-03 用户裁定）：领袖当众说过"你去某舱"，
         就把那个舱的任务换到当前位 —— 服从概率 = 本局号召力 ×「我有多信他」。
         号召力 0 的局一个都不听、1 的局全都听，**两端都不截断**。
         命令只在本夜有效（天亮重排，不留跨夜的隐性指令）。
         没照办的人记 `orderBroke`：那是能被同舱的人看见的事实（下次会议有人会提）。 */
      {
        const od=a.mind&&a.mind.order;
        if(od&&od.night===G.night){
          a.mind.order=null;
          const idx=a.tasks.findIndex((t,ix)=>ix>=a.tIdx&&M.points[t]&&M.points[t].room===od.room);
          const obeyP=(G.leaderCharisma||0)*obeyTrustMul(a,od.by);
          /* `idx===a.tIdx`（本来就要去那间）算**已经照办**，不是抗命：
             以前这条落进 else 记成 orderBroke，遥测会把"根本没动"的人算成拒绝，
             领袖服从率因此被系统性低估（行为不变，只是读数的口径纠正）。 */
          if(idx===a.tIdx||(idx>a.tIdx&&Math.random()<obeyP)){
            if(idx>a.tIdx){
              const cur=a.tasks[a.tIdx];a.tasks[a.tIdx]=a.tasks[idx];a.tasks[idx]=cur;
            }
            a.mind.orderDone=od.room;
            if(G.simMode&&G.simStats)G.simStats.orderObey=(G.simStats.orderObey||0)+1;
          }else{
            a.mind.orderBroke=od.room;
            if(G.simMode&&G.simStats)G.simStats.orderRefuse=(G.simStats.orderRefuse||0)+1;
          }
        }
      }
      let p=M.points[a.tasks[a.tIdx]];
      /* 2026-11-21/22：断电舱（或终结者时刻被永久锁门的外舱）任务点开不了工——优先切去可做的剩余任务，否则巡舱游荡 */
      const taskLocked=pt=>!pt||(G.roomOut&&G.roomOut[pt.room]>0)||(G.terminator&&roomIdAt(a.x,a.y)!==pt.room);
      if(taskLocked(p)){
        const alt=a.tasks.findIndex((t,ix)=>ix>a.tIdx&&!taskLocked(M.points[t]));
        if(alt>a.tIdx){const cur=a.tasks[a.tIdx];a.tasks[a.tIdx]=a.tasks[alt];a.tasks[alt]=cur;p=M.points[a.tasks[a.tIdx]];}
        else{peer.aiIdleRoam(a,dt);return;}
      }
      if(Math.hypot(p.x-a.x,p.y-a.y)<2.8){
        const th=peer.taskThreat(a,p.dur)||peer.gunThreatFrom(a);
        if(th){peer.dodgeOrFlee(a,dt,th);return;}
        a.doing=p.dur; a._dur=a.doing; a._doing='task';
        a._taskPt=a.tasks[a.tIdx];
        /* 看见做任务（进行中）+15（2026-11-21 用户裁定）：同一任务只广播一次 */
        credBroadcast(a,'taskDoing',a.x,a.y);
      }else{
        walkTo(a,p.x,p.y);
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        else peer.aiIdleRoam(a,dt);
      }
    }
    /* ---- 藏尸点 / 藏尸对象 ---- */

    return {
      aiGhost,
      aiDowned,
      isHostileDowned,
      interruptHostileSelfRevive,
      dropStaleFix,
      aiHuman
    };
  }

  global.SKHumanBrain = { create };
})(typeof window !== 'undefined' ? window : globalThis);

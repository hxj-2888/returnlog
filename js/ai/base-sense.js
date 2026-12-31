/* =============================================================
 * SKBaseSense · AI 基座感知与威胁评估
 * 职责：视野 / 暴露度 / 持枪威胁 / 追击恐慌 / 刀距风险 / 暗室衰减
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

    /* ---- OBB 走廊掩体 + 静态掩体弹道遮挡与探头感知工具（判空安全回退） ---- */
    function _corrApi() { return global.SKCorridorCover || null; }

    function _segHitsAABB(x0, y0, x1, y1, minX, minY, maxX, maxY) {
      const dx = x1 - x0, dy = y1 - y0;
      let tmin = 0, tmax = 1;
      if (Math.abs(dx) < 1e-9) {
        if (x0 < minX || x0 > maxX) return false;
      } else {
        let tx1 = (minX - x0) / dx, tx2 = (maxX - x0) / dx;
        if (tx1 > tx2) { const t = tx1; tx1 = tx2; tx2 = t; }
        if (tx1 > tmin) tmin = tx1;
        if (tx2 < tmax) tmax = tx2;
        if (tmin > tmax) return false;
      }
      if (Math.abs(dy) < 1e-9) {
        if (y0 < minY || y0 > maxY) return false;
      } else {
        let ty1 = (minY - y0) / dy, ty2 = (maxY - y0) / dy;
        if (ty1 > ty2) { const t = ty1; ty1 = ty2; ty2 = t; }
        if (ty1 > tmin) tmin = ty1;
        if (ty2 < tmax) tmax = ty2;
        if (tmin > tmax) return false;
      }
      return tmin <= tmax && tmax > 0.001 && tmin < 0.999;
    }

    function shotLineBlocked(x0, y0, x1, y1, padOpt) {
      const pad = padOpt != null ? padOpt : ((SKSanity.COVER_AI && SKSanity.COVER_AI.rayPad) || 0.08);
      if (global.SKBotBase && typeof global.SKBotBase.coverBlocksSeg === 'function') {
        return global.SKBotBase.coverBlocksSeg(x0, y0, x1, y1, pad, M);
      }
      const api = _corrApi();
      if (api && typeof api.anySegHits === 'function' && api.anySegHits(x0, y0, x1, y1, pad)) return true;
      if (typeof global.SKCoverBlocksRay === 'function' && global.SKCoverBlocksRay(x0, y0, x1, y1)) return true;
      if (M && M.cover) {
        const geo = global.SKGeo;
        for (let i = 0; i < M.cover.length; i++) {
          const c = M.cover[i];
          if (!c || c.passable || c.walkable) continue;
          const hasPoly = Array.isArray(c.poly) && c.poly.length >= 3;
          const hasRect = c.w > 0 && c.h > 0;
          if (!hasPoly && !hasRect) continue;
          const blocks = (geo && typeof geo.coverBlocksBullet === 'function' && hasRect)
            ? !!geo.coverBlocksBullet(c)
            : (!c.low && !c.knee);
          if (!blocks) continue;
          if (hasPoly && geo && typeof geo.segHitsPoly === 'function') {
            if (geo.segHitsPoly(x0, y0, x1, y1, c.poly)) return true;
          } else if (hasRect && _segHitsAABB(x0, y0, x1, y1, c.x - pad, c.y - pad, c.x + c.w + pad, c.y + c.h + pad)) {
            return true;
          }
        }
      }
      return false;
    }

    function canFireClear(a, tx, ty) {
      if (!a) return false;
      return losNow(a.x, a.y, tx, ty) && !shotLineBlocked(a.x, a.y, tx, ty);
    }

    function computePeekSpot(a, tx, ty) {
      if (!a) return null;
      if (global.SKBotBase && typeof global.SKBotBase.computePeekSpot === 'function') {
        return global.SKBotBase.computePeekSpot({ free, losNow, M }, a, tx, ty);
      }
      const ang = Math.atan2(ty - a.y, tx - a.x);
      const px = -Math.sin(ang), py = Math.cos(ang);
      const dists = (SKSanity.COVER_AI && SKSanity.COVER_AI.peekDists) || [0.85, 1.15, 1.4];
      for (const sd of [1, -1]) {
        for (const step of dists) {
          const nx = a.x + px * sd * step, ny = a.y + py * sd * step;
          if (!free(nx, ny)) continue;
          if (!shotLineBlocked(nx, ny, tx, ty) && losNow(nx, ny, tx, ty)) return { x: nx, y: ny };
        }
      }
      return null;
    }

    /* 检测附近正在倒计时的手雷/燃烧弹等爆炸威胁源，供掩体避险吃 70% 爆炸减伤 */
    function nearbyBlastThreat(a, maxDist) {
      const G = getG();
      if (!G || !a) return null;
      const list = (G.modeState && Array.isArray(G.modeState.grenades)) ? G.modeState.grenades
        : (Array.isArray(G.grenades) ? G.grenades : null);
      if (!list || !list.length) return null;
      const lim = maxDist != null ? maxDist : ((SKSanity.COVER_AI && SKSanity.COVER_AI.blastWarnRange) || 6.2);
      let best = null, bd = lim;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        if (!g || g.detonated) continue;
        if (g.type === 'smoke') continue;
        const gx = g.tx != null ? g.tx : g.x;
        const gy = g.ty != null ? g.ty : g.y;
        if (gx == null || gy == null) continue;
        const d = Math.hypot(gx - a.x, gy - a.y);
        if (d < bd) { bd = d; best = { x: gx, y: gy, dist: d, type: g.type || 'grenade' }; }
      }
      return best;
    }

    function taskThreat(a,remain){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||a.alien||!a.alive||a.downed)return null;
      const kn=bestKnownTarget(a);
      if(!kn)return null;
      const t=G.agents[kn.i];
      if(!t||!t.alive||t.downed||t===a)return null;
      const d=Math.hypot(t.x-a.x,t.y-a.y);
      /* 2026-11-18：删掉 `d>7` 这条固定格数 —— "追我的人我察觉得到吗"走 R5.3 同一条
         视野判据：亮舱整间可见时 20 米外逼近也看得见，暗处背对他时 6 米外也察觉不到。
         下面的 `d>3.5` 保留：那是"他没在动但已经贴到跟前"的近身预警，属位移取舍不是感知。 */
      if(!aiCanSee(a,t.x,t.y))return null;
      const closing=!!(t.moving||(t.path&&t.path.length));
      if(!closing&&d>3.5)return null;
      const travel=d/Math.max(1,moveSpeed(t));
      /* 弃修阈值随性格：激进的人剩下 1 秒也要修完，谨慎的人早早就跑（2026-10-31） */
      return (remain==null?2.5:remain)>(travel-0.6)*SKTrait.C.fleeThreshold(a)?t:null;
    }

    function knifeDiscoveryRisk(a,tgt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const K=SKSanity.KNIFE,H=K.discoverHorizon;
      const ang=Math.atan2(tgt.y-a.y,tgt.x-a.x);
      let invis=1,vis=0,mateVis=0,nonMateN=0;
      const F={right:[1,0],left:[-1,0],down:[0,1],up:[0,-1]};
      for(const w of G.agents){
        /* 目标本人不算"目击者"（他当然看得见自己被刀）；发现指的是第三方 */
        if(w===a||w===tgt||!w.alive||w.downed||w.detained)continue;
        /* 同在这一刀半圆劈砍范围内的非队友会一并倒地，不计为存活目击者（沿用权重乘数，无特判分支） */
        const swept=!isMate(a,w.i)&&inKnifeArc(a,w.x,w.y,SKSanity.REACH.knife,ang);
        const f=F[w.dir]||[1,0],sp=moveSpeed(w);
        const px=w.x+f[0]*sp*H,py=w.y+f[1]*sp*H;
        const R=Math.max(6,sightRangeAt(px,py));
        const see=aiCanSee(w,tgt.x,tgt.y,R)||aiCanSee(w,a.x,a.y,R);
        if(!see)continue;
        const d=Math.hypot(px-tgt.x,py-tgt.y);
        const wt=Math.max(0.3,Math.min(1,1.4-d/12));   /* 距离衰减：贴脸 1 → 12 米外 0.3 */
        if(isMate(a,w.i))mateVis+=wt; else { vis+=(1-+swept)*wt; if(!swept)nonMateN++; }
      }
      invis=Math.max(0,1-vis);              /* 全员看不见 → 1 */
      const share=(vis+mateVis)>0?mateVis/(vis+mateVis):1;
      return {risk:1-invis,share:share,nonMateN:nonMateN};
    }

    function knifeWouldHitMate(a,tgt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!a.alien||!tgt)return false;
      const ang=Math.atan2(tgt.y-a.y,tgt.x-a.x);
      for(const m of G.agents){
        if(m===a||m===tgt||!m.alive||m.downed)continue;
        if(isMate(a,m.i)&&!peer.mateBetrayKillAllowed(a,m)&&inKnifeArc(a,m.x,m.y,SKSanity.REACH.knife,ang))return true;
      }
      return false;
    }

    function knifeBlocked(a,tgt){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(knifeLockLeft()>0)return true;
      if(knifeWouldHitMate(a,tgt))return true;
      const K=SKSanity.KNIFE;
      const r=knifeDiscoveryRisk(a,tgt);
      const eff=r.risk*(1-r.share);
      /* 方案 A：入夜前 20s 适度抢节奏，降低 risk 门槛 */
      const inRushWin=(NIGHT-G.t)<=(K.rushWinSec||0);
      const effAdj=inRushWin?eff*(K.rushRiskMul||1):eff;
      /* 无目击或全队友放行；仅 1 名非队友目击者时按 singleWitnessRiskCap 放宽冒险出刀 */
      if(r.nonMateN<=1)return effAdj>(K.singleWitnessRiskCap||0);
      return eff>1e-6;
    }

    /* 突然回头：异形回头刀/枪、人类回头枪。给进攻第二种形状，也让带枪者能突然转身。
       只读朝向/距离/手持，不读心；冷却按人记；数值在 SKSanity.TURN。 */

    function gunThreatFrom(a){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!G||!a||!a.alive||a.downed||a.detained||a.drag!=null)return null;
      /* 同一逻辑步内结果确定（纯读取）：缓存复用消除单步内重复 3 次以上全量遍历 */
      const step=global.__SK_LOGIC_STEP__||0;
      if(a._gtStep===step&&a._gtValid&&a._gtX===a.x&&a._gtY===a.y)return a._gtBest;
      const maxR=(SKSanity.SHOT.range||8)+1.5;
      const mem=(a.mind&&a.mind.mem)||[];
      let best=null, bd=1e9;
      const isLastAlien=lastAlienEvo(a);
      for(const o of G.agents){
        if(!o||o===a||!o.alive||o.downed||o.detained)continue;
        if(a.alien&&isMate(a,o.i))continue;
        const d=Math.hypot(o.x-a.x,o.y-a.y);
        if(d>maxR||d<1.2||d>=bd)continue;
        /* 纯函数廉价过滤前置：朝向角、威胁线索、敌对概率均不产生副作用，
           先过滤再跑昂贵的 LOS 射线与掩体遮挡，最终布尔交集与顺序无关、结果完全一致。 */
        let armedCue=false;
        if(isLastAlien){
          if((o.bullet|0)<1)continue;
          armedCue=true;
        }else if(G.terminator){
          armedCue=(a.alien!==o.alien);
        }else if(o.act&&o.act.kind==='shoot'){
          armedCue=true;
        }else{
          const hp=hostileProb(a,o);
          if(a.alien){
            if(hp>=0.58)armedCue=true;
          }else{
            const kn=a.mind&&a.mind.known&&a.mind.known[o.i];
            const flw=a.mind&&a.mind._follow&&a.mind._follow[o.i]&&a.mind._follow[o.i].acc>=1.2;
            if(kn||almostFoeOf(a,o.i)||a.suspect===o.i||beliefOf(a,o.i)>=0.30||hp>=0.45||flw)armedCue=true;
          }
          if(!armedCue){
            for(let k=mem.length-1;k>=0;k--){
              const e=mem[k];
              if(e&&e.subj===o.i&&e.night===G.night&&(e.kind==='saw_shot'||e.kind==='saw_loot'||e.kind==='loot_bullet')){
                armedCue=true;break;
              }
            }
            const whyO=(a.mind&&a.mind.why&&a.mind.why[o.i])||[];
            if(!armedCue&&whyO.some(e=>e&&e.night===G.night&&(e.kind==='loot_bullet'||e.kind==='saw_shot')))armedCue=true;
          }
        }
        if(!armedCue)continue;
        const angToMe=Math.atan2(a.y-o.y,a.x-o.x);
        const oAim=(o===G.me&&!G.spectMode&&G.aimX!=null&&G.aimY!=null)
          ?Math.atan2(G.aimY-o.y,G.aimX-o.x):agentAimAng(o);
        let dd=Math.abs(angToMe-oAim); if(dd>Math.PI)dd=2*Math.PI-dd;
        if(dd>Math.PI*((a._dodgeT||0)>0?0.34:0.22))continue;
        /* 昂贵几何射线最后做，且只验 d<bd 的最近候选 */
        if(!losNow(o.x,o.y,a.x,a.y)||shotLineBlocked(o.x,o.y,a.x,a.y))continue;
        if(!G.terminator&&!isLastAlien&&!aiCanSee(a,o.x,o.y))continue;
        bd=d;best=o;
      }
      a._gtStep=step;a._gtBest=best;a._gtValid=true;a._gtX=a.x;a._gtY=a.y;
      return best;
    }
    /* 追击恐慌状态更新（人类 AI 与内鬼 AI 共用，仅基于视野内可观测朝向与移动） */

    function updatePursuitPanic(a,dt){ const G=getG();
      if(!G||!a||!a.alive||a.downed||a.detained){if(a)a._pursuit=null;return null;}
      const SH=SKSanity.SHOT||{};
      const decay=(SH.panicDecayMul!=null?SH.panicDecayMul:1.5);
      let pursuer=null, bestD=1e9;
      for(const o of G.agents){
        if(!o||o===a||!o.alive||o.downed||o.detained)continue;
        if(a.alien&&isMate(a,o.i))continue;
        const dx=a.x-o.x, dy=a.y-o.y, d=Math.hypot(dx,dy);
        if(d>10.5||!aiCanSee(a,o.x,o.y))continue;
        const moving=!!(o.moving||(o.path&&o.path.length));
        if(!moving&&d>3.2)continue;
        const angToMe=Math.atan2(dy,dx);
        const oAim=(o===G.me&&!G.spectMode&&G.aimX!=null&&G.aimY!=null)
          ?Math.atan2(G.aimY-o.y,G.aimX-o.x):agentAimAng(o);
        if(moving&&Math.cos(angToMe-oAim)<0.35&&d>3.2)continue;
        if(d<bestD){bestD=d;pursuer=o;}
      }
      if(pursuer){
        if(!a._pursuit||a._pursuit.by!==pursuer.i)a._pursuit={by:pursuer.i,t:dt};
        else a._pursuit.t=Math.min(30,a._pursuit.t+dt);
      }else if(a._pursuit){
        a._pursuit.t-=dt*decay;
        if(a._pursuit.t<=0)a._pursuit=null;
      }
      return a._pursuit;
    }
    /* 追击恐慌开枪：连续被追击越久越可能用子弹射击追击者，满 panicFullSec(15s) 必定开枪 */

    function chaseThreat(a){ const G=getG();
      if(!G||!a||!a.alive||a.downed||a.detained)return null;
      let best=null, bestU=0;
      for(const o of G.agents){
        if(!o||o===a||!o.alive||o.downed)continue;
        if(a.alien&&isMate(a,o))continue;
        const dx=a.x-o.x, dy=a.y-o.y, d=Math.hypot(dx,dy);
        if(d>10.5||!aiCanSee(a,o.x,o.y))continue;
        const moving=!!(o.moving||(o.path&&o.path.length));
        if(!moving&&d>3.2)continue;
        const angToMe=Math.atan2(dy,dx);
        const oAim=(o===G.me&&!G.spectMode&&G.aimX!=null&&G.aimY!=null)
          ?Math.atan2(G.aimY-o.y,G.aimX-o.x):agentAimAng(o);
        if(moving&&Math.cos(angToMe-oAim)<0.35&&d>3.2)continue;
        let threat=0;
        if(!a.alien){
          const known=(a.mind&&a.mind.known&&a.mind.known[o.i])?1:0;
          const sus=(a.mind&&a.mind.sus&&a.mind.sus[o.i])||0;
          const trust=(a.mind&&a.mind.trust&&a.mind.trust[o.i])||0;
          const red=(o.redT||0)>0?1:0;
          if(!known&&!red&&sus<0.28&&trust>-0.15)continue;
          threat=Math.max(0,Math.min(1.2,Math.max(0,-trust)*0.9+sus*0.95+known*1.0+red*0.8));
        }else{
          const armed=(o.bullet>0)?1.0:0;
          const sus=(a.mind&&a.mind.sus&&a.mind.sus[o.i])||0;
          if(!armed&&sus<0.30)continue;
          threat=armed*(a.knife<=0?1.15:0.75)+sus*0.35;
        }
        if(threat<=0.20)continue;
        const SHp=SKSanity.SHOT||{};
        const minS=SHp.panicMinSec!=null?SHp.panicMinSec:3, fullS=SHp.panicFullSec!=null?SHp.panicFullSec:15;
        const panicBoost=(a._pursuit&&a._pursuit.by===o.i&&a._pursuit.t>=minS)
          ?(4.5*Math.min(1,(a._pursuit.t-minS)/Math.max(0.5,fullS-minS))):0;
        const u=threat*(13.5/Math.max(1.8,d))+panicBoost;
        if(u>bestU){bestU=u;best={t:o,u:u,d:d,knife:d<=4.4};}
      }
      return best;
    }
    /* 统一刀伤 + 枪伤躲避步进：长前瞻通道检测 + 逼角改走 A* 脱困，消除原地来回转 */

    function recentWitness(a,sec){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      if(!a||!a.mind||!a.mind.seenBy)return false;
      const now=evNow();
      for(const k in a.mind.seenBy){
        if(now-(a.mind.seenBy[k].t||0)>=sec)continue;
        const w=G.agents[+k];
        if(w&&w.alive&&!w.downed)return true;
      }
      return false;
    }
    /* 某个位置（通常是受害者脚下）除了受害者以外，还有哪些活人看得见。
       不按 alien 过滤：AI 不读取队友身份，异形同伴也会被当成"旁人"。
       半径与 witnessAlienAction 的 6 米取证一致，避免"规则看不见、实际被看到"。 */
    /* ---- 出手隐蔽性（2026-11-01）----
       理智层要的是"这一下有多显眼"，不是"几个人在 6 米内"。这里只负责把游戏状态
       换成暴露度需要的输入，权重与汇总的数学全在 js/ai/sanity.js（纯函数、可单测）。
       sightRangeAt 与玩家侧 visibleAt 同一口径：亮房整间、亮走廊 12 米、暗房 2.8 米 ——
       以前 AI 一律按 6 米数人头，亮房里 10 米外的证人它根本看不见，
       于是会当着人出刀而自以为没人发现（会议室对角线 44.9 米）。 */

    function sightRangeAt(x,y){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const r=roomAt(x,y);
      if(r&&G.lit[r.id]){
        /* 与 observerVisionAt 同一条视口上限：预筛半径不大于"屏幕能看到的范围"
           （42×16 的会议室不再返回 48 米，那是 AI 多看的根源）。 */
        return Math.min(Math.max(r.rect[2],r.rect[3])*SGT.litRoomMul,
          Math.max(SGT.litViewHalfW,SGT.litViewHalfH));
      }
      if(!r&&inCorr(x,y)&&G.corrLit)return SGT.corrR;
      return HUMAN_DARK_R;
    }
    /* 逃逸距离：出刀后 killer.redT=RED_BODY.dur 红身，离门/管道口越近越容易走干净 */

    function exitDistAt(x,y){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      let best=1e9;
      for(const d of (G.doors||[]))best=Math.min(best,Math.hypot(d.x-x,d.y-y));
      for(const q of M.pipes)best=Math.min(best,Math.hypot(q.x-x,q.y-y));
      return best;
    }
    /* 暴露度 ∈ [0,1]：0 = 完全没人看得见，1 = 一群人围着看。
       except = 这一刀的**受害者**：他当然看得见，但他躲不掉，不能算进"可避免的暴露"，
       否则任何一次出手都会自带 1.0 的暴露分，理智线永远过不去。 */

    function exposureAt(a,x,y,except){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const R=Math.max(HUMAN_LIGHT_R,sightRangeAt(x,y));
      const ws=[];
      for(const w of G.agents){
        if(w===a||w===except||!w.alive||w.downed||w.detained||isMate(a,w.i))continue;
        if(attention(w)!=='online')continue;
        const d=Math.hypot(w.x-x,w.y-y);
        if(d>R||!aiCanSee(w,x,y,R))continue;
        /* 与目标同处一刀劈砍半径内的第三方可一并收割，曝光权重按 (1 - swept) 归零 */
        const swept=except?+(d<=SKSanity.REACH.knife):0;
        const ww=SKSanity.witnessWeight(d,R,w.doing>0)*(1-swept);
        if(ww>0)ws.push(ww);
      }
      return SKSanity.exposure(ws,SKSanity.escapeCost(exitDistAt(x,y)));
    }
    /* 「人群密度」这个纯距离口径（crowdAt）2026-11-18 已删除：
       它的三处用途（出刀 / 破坏 / 拉闸的"在人群里就不干"）全部并入下面 watchersAt
       的"有几个人**能看见**"一条判据（R5.3）。见 docs/CORE_RULES.md R5.3「实现已对齐」。 */
    /* 数"有几个人能看见这一下"。
       ⚠ 半径不能只调用方给多少就量多少：以前刀口那条固定 6 米，
       而亮舱/亮走廊按 `sightRangeAt` 是**整间可见**（会议室对角 42 米）——
       于是异形会当着满屋子人出刀，还自以为没人看见。
       现在取两者的较大值：调用方的 `rad` 只是"我至少关心这么远"，
       真正的可见性判据仍然是那条全船统一的 `aiCanSee`（亮区整片、暗处近身圆）。 */

    function watchersAt(a,x,y,rad,except){ const G=getG(), SND=getSND(), SHOOT_K=getShootK();
      const out=[];
      const R=Math.max(rad||0,HUMAN_LIGHT_R,sightRangeAt(x,y));
      for(const w of G.agents){
        if(w===a||w===except||!w.alive||w.downed||w.detained)continue;
        /* A 批（2026-11-05）：做小游戏 / 开遮罩的人看不见，不计入观众表 */
        if(attention(w)!=='online')continue;
        if(Math.hypot(w.x-x,w.y-y)>R)continue;
        if(!aiCanSee(w,x,y,R))continue;
        out.push(w);
      }
      return out;
    }
    /* 报告前的"不在场"落点：先去 6~24 米外的房间晃一圈，再回现场 */

    return {
      shotLineBlocked,
      canFireClear,
      computePeekSpot,
      nearbyBlastThreat,
      taskThreat,
      knifeDiscoveryRisk,
      knifeWouldHitMate,
      knifeBlocked,
      gunThreatFrom,
      updatePursuitPanic,
      chaseThreat,
      recentWitness,
      sightRangeAt,
      exitDistAt,
      exposureAt,
      watchersAt
    };
  }

  global.SKBaseSense = { create };
})(typeof window !== 'undefined' ? window : globalThis);

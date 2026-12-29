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

    /* ---- OBB 走廊掩体移动避障、停滞脱困与战术掩护点 ---- */
    function _covCfg() {
      return (SKSanity && SKSanity.COVER_AI) || {
        agentRadius: 0.28, probeDist: 1.05, rayPad: 0.08,
        tacticalRange: 4.5, coverBackPad: 0.65,
        stuckSec: 0.35, stuckMinMove: 0.09, unstuckPush: 1.05
      };
    }

    function _corrSegHits(x0, y0, x1, y1, pad) {
      if (global.SKBotBase && typeof global.SKBotBase.corrSegHits === 'function') {
        return global.SKBotBase.corrSegHits(x0, y0, x1, y1, pad);
      }
      const api = global.SKCorridorCover;
      if (api && typeof api.anySegHits === 'function') {
        return !!api.anySegHits(x0, y0, x1, y1, pad != null ? pad : _covCfg().agentRadius);
      }
      return false;
    }

    function _pointInCorrWall(px, py, pad) {
      if (global.SKBotBase && typeof global.SKBotBase.pointInCorrWall === 'function') {
        return global.SKBotBase.pointInCorrWall(px, py, pad);
      }
      const api = global.SKCorridorCover;
      if (!api || typeof api.getWalls !== 'function') return false;
      const ws = api.getWalls() || [];
      const p = pad != null ? pad : _covCfg().agentRadius;
      for (let i = 0; i < ws.length; i++) {
        if (typeof api.pointInWall === 'function' && api.pointInWall(ws[i], px, py, p)) return true;
      }
      return false;
    }

    function _nearestCorrWall(px, py, maxDist) {
      if (global.SKBotBase && typeof global.SKBotBase.nearestCorrWall === 'function') {
        return global.SKBotBase.nearestCorrWall(px, py, maxDist);
      }
      const api = global.SKCorridorCover;
      if (!api || typeof api.nearestWall !== 'function') return null;
      const res = api.nearestWall(px, py, maxDist != null ? maxDist : _covCfg().tacticalRange);
      if (!res) return null;
      return res.wall ? res : { wall: res, dist: Math.hypot((res.cx || res.x) - px, (res.cy || res.y) - py) };
    }

    function _wallOpenDir(w) {
      if (global.SKBotBase && typeof global.SKBotBase.wallOpenDir === 'function') {
        return global.SKBotBase.wallOpenDir(w, free);
      }
      const nx = w && w.cos != null ? w.cos : Math.cos((w && w.normalAng) || 0);
      const ny = w && w.sin != null ? w.sin : Math.sin((w && w.normalAng) || 0);
      const side = (w && (w.wallSide === 1 || w.wallSide === -1)) ? -w.wallSide : 1;
      return [nx * side, ny * side];
    }

    /* 战术掩体背离威胁点：同时覆盖走廊掩体与室内 M.cover（high/glass），无高掩体时回退 low/knee 半身掩体 */
    function findTacticalCoverSpot(a, threat, maxDist) {
      if (!a || !threat) return null;
      const cfg = _covCfg();
      const lim = maxDist != null ? maxDist : cfg.tacticalRange;
      const backPad = cfg.coverBackPad != null ? cfg.coverBackPad : 0.65;
      let best = null, bestD = 1e9;

      const tryCoverCenter = (cx, cy, halfSpan) => {
        const dx = threat.x - cx, dy = threat.y - cy;
        const dl = Math.hypot(dx, dy);
        if (dl < 0.35) return;
        const dirX = dx / dl, dirY = dy / dl;
        const pad = halfSpan + backPad;
        const cands = [
          [cx - dirX * pad, cy - dirY * pad],
          [cx - dirX * (pad + 0.35), cy - dirY * (pad + 0.35)],
          [cx - dirX * pad - dirY * 0.45, cy - dirY * pad + dirX * 0.45],
          [cx - dirX * pad + dirY * 0.45, cy - dirY * pad - dirX * 0.45]
        ];
        for (let i = 0; i < cands.length; i++) {
          const sx = cands[i][0], sy = cands[i][1];
          const dm = Math.hypot(sx - a.x, sy - a.y);
          if (dm >= bestD || dm > lim + 1.2) continue;
          if (!free(sx, sy) || _pointInCorrWall(sx, sy, cfg.agentRadius)) continue;
          if (peer.shotLineBlocked && !peer.shotLineBlocked(threat.x, threat.y, sx, sy)) continue;
          bestD = dm;
          best = [sx, sy];
          break;
        }
      };

      const near = _nearestCorrWall(a.x, a.y, lim);
      if (near && near.wall) {
        const w = near.wall;
        const cx = w.cx != null ? w.cx : (w.x + w.w * 0.5);
        const cy = w.cy != null ? w.cy : (w.y + w.h * 0.5);
        const hy = w.hy != null ? w.hy : Math.min(w.w || 0.6, w.h || 0.6) * 0.5;
        tryCoverCenter(cx, cy, hy);
      }

      /* 补充室内 M.cover 中的 high / glass 弹道阻挡掩体（支持矩形与 poly） */
      const covers = (M && M.cover) ? M.cover : null;
      if (covers && covers.length) {
        const B = global.SKBotBase;
        const geo = global.SKGeo;
        for (let i = 0; i < covers.length; i++) {
          const c = covers[i];
          if (!c || c.passable || c.walkable) continue;
          const isBlock = (B && typeof B.isBulletBlockingCover === 'function')
            ? B.isBulletBlockingCover(c)
            : (geo && typeof geo.coverBlocksBullet === 'function' && c.w > 0 && c.h > 0 ? !!geo.coverBlocksBullet(c) : (!c.low && !c.knee));
          if (!isBlock) continue;
          let cx, cy, halfSpan;
          if (Array.isArray(c.poly) && c.poly.length >= 3) {
            let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
            for (let pi = 0; pi < c.poly.length; pi++) {
              const px = c.poly[pi][0], py = c.poly[pi][1];
              if (px < x0) x0 = px; if (px > x1) x1 = px;
              if (py < y0) y0 = py; if (py > y1) y1 = py;
            }
            cx = (x0 + x1) * 0.5; cy = (y0 + y1) * 0.5;
            halfSpan = Math.max(x1 - x0, y1 - y0) * 0.5;
          } else if (c.w > 0 && c.h > 0) {
            cx = c.x + c.w * 0.5; cy = c.y + c.h * 0.5;
            halfSpan = Math.max(c.w, c.h) * 0.5;
          } else continue;
          if (Math.hypot(cx - a.x, cy - a.y) > lim + halfSpan) continue;
          tryCoverCenter(cx, cy, halfSpan);
        }
      }

      if (best) return best;
      /* 无高掩体时回退 low / knee 半身掩体贴背位 */
      if (global.SKBotBase && typeof global.SKBotBase.pickHalfCoverSpot === 'function') {
        const half = global.SKBotBase.pickHalfCoverSpot({ G: getG(), M, free, losNow }, a, threat, null, lim);
        if (half) return [half.x, half.y];
      }
      return null;
    }

    /* 包装 stepMove：直奔下一航点前做短射线 OBB 探测（触发 A* 重算或沿开口侧侧滑）+ 角点停滞自动脱困 */
    function stepMoveSafe(a, dt, spd, goalX, goalY) {
      if (!a) return;
      const cfg = _covCfg();
      if ((a._covRepathCD || 0) > 0) a._covRepathCD = Math.max(0, a._covRepathCD - dt);
      const ox = a.x, oy = a.y;
      const hasPath = !!(a.path && a.path.length);
      const endPt = hasPath ? a.path[a.path.length - 1] : null;
      const tx = goalX != null ? goalX : (endPt ? endPt[0] : null);
      const ty = goalY != null ? goalY : (endPt ? endPt[1] : null);

      /* 1. 前向短射线检测：若前方直连段命中走廊 OBB 掩体，优先重算 A*，否则沿开口侧 (-wallSide) 平滑侧滑 */
      if (hasPath) {
        const wp = a.path[0];
        const dx = wp[0] - a.x, dy = wp[1] - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.12) {
          const probe = Math.min(d, cfg.probeDist);
          const nx = a.x + (dx / d) * probe, ny = a.y + (dy / d) * probe;
          if (_corrSegHits(a.x, a.y, nx, ny, cfg.agentRadius)) {
            if ((a._covRepathCD || 0) <= 0 && tx != null && ty != null) {
              a._covRepathCD = 0.25;
              a._pathCD = 0;
              a.path = null;
              walkTo(a, tx, ty);
            }
            if (!a.path || !a.path.length || _corrSegHits(a.x, a.y, a.path[0][0], a.path[0][1], cfg.agentRadius)) {
              const near = _nearestCorrWall(a.x, a.y, 2.5);
              if (near && near.wall) {
                const od = _wallOpenDir(near.wall);
                const slide = Math.max(0.25, spd * dt * 1.15);
                const sx = a.x + od[0] * slide, sy = a.y + od[1] * slide;
                if (free(sx, sy) && !doorBlockedSegment(a.x, a.y, sx, sy) && !_pointInCorrWall(sx, sy, cfg.agentRadius * 0.85)) {
                  a.x = sx; a.y = sy; a.moving = true;
                  a._vx = sx - ox; a._vy = sy - oy;
                  a._stepAcc = (a._stepAcc || 0) + Math.hypot(sx - ox, sy - oy);
                  return;
                }
              }
            }
          }
        }
      }

      stepMove(a, dt, spd);

      /* 2. 速度停滞检测：卡在掩体角点时，按多向候选微调脱困点并重建路径；连续停滞 >= 1.2s 强制推出碰撞壳 */
      if (a.path && a.path.length) {
        const moved = Math.hypot(a.x - ox, a.y - oy);
        if (moved < cfg.stuckMinMove * (dt / 0.35)) {
          a._covStuckT = (a._covStuckT || 0) + dt;
          a._covStuckTotalT = (a._covStuckTotalT || 0) + dt;
          const geo = global.SKGeo;
          if (a._covStuckTotalT >= 1.2) {
            a._covStuckTotalT = 0;
            a._covStuckT = 0;
            if (a.path && a.path.length) a.path.shift();
            const agentR = (geo && geo.AGENT_R) ? geo.AGENT_R : 0.30;
            if (geo && typeof geo.pushOutCorridor === 'function') {
              const po = geo.pushOutCorridor(a.x, a.y, agentR);
              if (po && po.hit) { a.x = po.x; a.y = po.y; }
            }
            const nf = nearestFree(a.x, a.y, agentR);
            if (nf && nf.length >= 2) { a.x = nf[0]; a.y = nf[1]; }
            a._pathCD = 0;
            a.path = null;
            if (tx != null && ty != null) walkTo(a, tx, ty);
          } else if (a._covStuckT >= cfg.stuckSec) {
            a._covStuckT = 0;
            const near = _nearestCorrWall(a.x, a.y, 2.3);
            if (near && near.wall) {
              const od = _wallOpenDir(near.wall);
              const ox0 = od[0], oy0 = od[1], tx0 = -oy0, ty0 = ox0, S2 = Math.SQRT1_2;
              const dirs = [
                [ox0, oy0], [-ox0, -oy0], [tx0, ty0], [-tx0, -ty0],
                [(ox0 + tx0) * S2, (oy0 + ty0) * S2],
                [(ox0 - tx0) * S2, (oy0 - ty0) * S2],
                [(-ox0 + tx0) * S2, (-oy0 + ty0) * S2],
                [(-ox0 - tx0) * S2, (-oy0 - ty0) * S2]
              ];
              const dists = [0.65, 1.05, 1.45];
              const canStandFn = (geo && typeof geo.canStand === 'function') ? geo.canStand : null;
              let fx = null, fy = null;
              for (let di = 0; di < dirs.length && fx == null; di++) {
                for (let ki = 0; ki < dists.length; ki++) {
                  const ux = a.x + dirs[di][0] * dists[ki];
                  const uy = a.y + dirs[di][1] * dists[ki];
                  if (canStandFn ? !canStandFn(ux, uy, 0.32) : !free(ux, uy)) continue;
                  if (_corrSegHits(a.x, a.y, ux, uy, 0.28)) continue;
                  if (doorBlockedSegment(a.x, a.y, ux, uy)) continue;
                  fx = ux; fy = uy;
                  break;
                }
              }
              if (fx != null) {
                a._pathCD = 0;
                a.path = null;
                if (tx != null && ty != null) {
                  walkTo(a, tx, ty);
                  if (a.path && a.path.length) a.path.unshift([fx, fy]);
                  else a.path = [[fx, fy], [tx, ty]];
                } else {
                  a.path = [[fx, fy]];
                }
              }
            }
          }
        } else {
          a._covStuckT = 0;
          a._covStuckTotalT = 0;
        }
      } else {
        a._covStuckT = 0;
        a._covStuckTotalT = 0;
      }
    }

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
      if(a.path&&a.path.length)stepMoveSafe(a,dt,moveSpeed(a));
      else a.moving=false;
    }
    /* 人类 AI 幽灵（2026-11-01 改）：**不再修故障**，全力做剩余任务；
       任务进度严格受 ghostPts 额度限制（每只幽灵最多 GHOST_TASK_CAP 分），额度耗尽进入游荡。 */

    function repathToTarget(a,dt,tx,ty,key,thr){
      const dMove=thr||0.8;
      const cfg=_covCfg();
      if(a.path&&a.path.length){
        const e=a.path[a.path.length-1];
        const wp0=a.path[0];
        a._repathT=(a._repathT||0)+dt;
        if(a._pathFor!==key)a.path=null;
        else if(wp0&&_corrSegHits(a.x,a.y,wp0[0],wp0[1],cfg.agentRadius)){
          a.path=null; a._pathCD=0;
        }
        else if(a._repathT>=0.2){
          a._repathT=0;
          if(Math.hypot(tx-e[0],ty-e[1])>=dMove)a.path=null;
        }
      }
      if(!a.path||!a.path.length){
        walkTo(a,tx,ty);
        a._pathFor=key;
        if(a.path&&a.path.length>1&&pathClear(a.x,a.y,a.path[1][0],a.path[1][1])&&
           !_corrSegHits(a.x,a.y,a.path[1][0],a.path[1][1],cfg.agentRadius))a.path.shift();
      }
    }

    function safeEscapeSpot(a,from){
      const G=getG(), curR=roomAt(a.x,a.y);
      if(from&&(!G||!G.terminator)){
        const cov=findTacticalCoverSpot(a,from,_covCfg().tacticalRange);
        if(cov&&Math.hypot(cov[0]-a.x,cov[1]-a.y)>0.45)return cov;
      }
      const baseAng=from?Math.atan2(a.y-from.y,a.x-from.x):Math.random()*6.283;
      const curD=from?Math.hypot(a.x-from.x,a.y-from.y):0;
      const offs=[0,0.45,-0.45,0.9,-0.9,1.35,-1.35,Math.PI];
      let best=null, bestSc=-1e9;
      for(const off of offs){
        const ang=baseAng+off;
        for(const dist of [8,6,4]){
          const tx=Math.max(1,Math.min(M.bounds.w-1,a.x+Math.cos(ang)*dist));
          const ty=Math.max(1,Math.min(M.bounds.h-1,a.y+Math.sin(ang)*dist));
          if(!free(tx,ty)||_pointInCorrWall(tx,ty,_covCfg().agentRadius))continue;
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
      if(threat){
        const cov=findTacticalCoverSpot(a,threat,_covCfg().tacticalRange);
        if(cov&&Math.hypot(cov[0]-a.x,cov[1]-a.y)>0.5){
          walkTo(a,cov[0],cov[1]);
          if(a.path&&a.path.length){stepMoveSafe(a,dt,moveSpeed(a),cov[0],cov[1]);return;}
        }
      }
      if(!gunDodgeStep(a,dt)){
        const q=safeEscapeSpot(a,threat);
        walkTo(a,q[0],q[1]);
        if(a.path&&a.path.length)stepMoveSafe(a,dt,moveSpeed(a),q[0],q[1]);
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

    /* ---- 步枪连射 / 切副手枪 / 换弹躲掩体 / 积分自动消费（仅在 SKWeaponEcon.isRifleMode(G) 激活） ---- */
    function isRifleMode() {
      const G = getG();
      const econ = global.SKWeaponEcon;
      return !!(econ && typeof econ.isRifleMode === 'function' && G && econ.isRifleMode(G));
    }

    function _econCfg() {
      if (global.SKBotBase && typeof global.SKBotBase.weaponEconCfg === 'function') {
        return global.SKBotBase.weaponEconCfg();
      }
      const econ = global.SKWeaponEcon;
      const cfg = (econ && typeof econ.getConfig === 'function' ? econ.getConfig() : null) ||
                  (SKSanity && SKSanity.WEAPON_ECON) || {};
      return {
        rifleInterval: (cfg.rifle && cfg.rifle.fireInterval != null) ? cfg.rifle.fireInterval : 0.125,
        pistolInterval: (cfg.pistol && cfg.pistol.fireInterval != null) ? cfg.pistol.fireInterval : 0.34,
        pistolCloseDist: 5.5,
        ammoCost: (cfg.shop && cfg.shop.ammoCost != null) ? cfg.shop.ammoCost : 50,
        throwCost: (cfg.shop && cfg.shop.throwCost != null) ? cfg.shop.throwCost : 50,
        lowAmmoThreshold: 16
      };
    }

    function _switchSlot(G, a, slot) {
      const econ = global.SKWeaponEcon;
      if (econ && typeof econ.switchSlot === 'function') econ.switchSlot(G, a, slot);
      else if (a) { a._weaponSlot = slot; a._activeSlot = slot; }
    }

    function canShootWeapon(a) {
      if (!a) return false;
      if (!isRifleMode()) return (a.bullet | 0) > 0;
      const magOk = (a._rifleMag | 0) > 0 && (a._rifleReloadT || 0) <= 0;
      const pistolOk = (a._pistolAmmo | 0) > 0;
      return magOk || pistolOk;
    }

    function tickEconDecision(a, dt) {
      const G = getG();
      if (!a || !a.alive || a.downed || a.detained || !isRifleMode()) return null;
      if (global.SKBotBase && typeof global.SKBotBase.tickWeaponEconAI === 'function') {
        return global.SKBotBase.tickWeaponEconAI({ G, M, free, losNow }, a, dt);
      }
      const econ = global.SKWeaponEcon;
      if (!econ) return null;
      a._aiEconCD = (a._aiEconCD || 0) - (dt || 0.05);
      if (a._aiEconCD > 0) return null;
      a._aiEconCD = 0.7 + Math.random() * 0.3;
      const cfg = _econCfg();
      const credits = a._credits | 0;
      if (credits < Math.min(cfg.ammoCost, cfg.throwCost)) return null;
      if (((a._rifleMag | 0) + (a._rifleReserve | 0)) < cfg.lowAmmoThreshold && credits >= cfg.ammoCost && typeof econ.buyAmmo === 'function') {
        const r1 = econ.buyAmmo(G, a);
        if (r1 && r1.ok) return { action: 'ammo', res: r1 };
      }
      if ((a._nadeAmmo | 0) <= 0 && credits >= cfg.throwCost && typeof econ.buyThrowable === 'function') {
        const pools = G && G.modeState && G.modeState.firePools;
        let enemyFire = false;
        if (Array.isArray(pools)) {
          for (let i = 0; i < pools.length; i++) {
            const fp = pools[i];
            if (fp && (fp.t == null || fp.t > 0) && fp.owner !== a.i && fp.alien !== a.alien) { enemyFire = true; break; }
          }
        }
        const role = a._ctrlRole;
        const tType = (role === 'rotate' || enemyFire) ? 'smoke' : (role === 'anchor' ? 'molotov' : (role === 'push' ? 'grenade' : (a.alien ? 'molotov' : 'grenade')));
        const r2 = econ.buyThrowable(G, a, tType);
        if (r2 && r2.ok) return { action: 'throwable', type: tType, res: r2 };
      }
      return null;
    }

    function prepareRifleEngage(a, dt, tgt, dist) {
      const G = getG();
      if ((a._aiFireCD || 0) > 0) a._aiFireCD = Math.max(0, a._aiFireCD - (dt || 0));
      if (global.SKBotBase && typeof global.SKBotBase.manageWeaponState === 'function') {
        return global.SKBotBase.manageWeaponState({ G, M, free, losNow }, a, tgt, dist);
      }
      if (!isRifleMode()) {
        return { rifleMode: false, slot: 1, reloading: false, needsCover: false, canFire: (a.bullet | 0) > 0, fireInterval: 0.85, outOfAmmo: (a.bullet | 0) <= 0 };
      }
      const econ = global.SKWeaponEcon;
      const cfg = _econCfg();
      const mag = a._rifleMag | 0, res = a._rifleReserve | 0, pistol = a._pistolAmmo | 0;
      const reloading = (a._rifleReloadT || 0) > 0;
      const d = dist != null ? dist : (tgt ? Math.hypot(tgt.x - a.x, tgt.y - a.y) : 1e9);
      const closeEnemy = !!(tgt && d < cfg.pistolCloseDist);
      if (reloading) {
        if (closeEnemy && pistol > 0) {
          if (a._weaponSlot !== 2) _switchSlot(G, a, 2);
          return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
        }
        if (a._weaponSlot !== 1) _switchSlot(G, a, 1);
        return { rifleMode: true, slot: 1, reloading: true, needsCover: true, canFire: false, fireInterval: cfg.rifleInterval, outOfAmmo: false };
      }
      if (mag > 0) {
        if (a._weaponSlot !== 1) _switchSlot(G, a, 1);
        return { rifleMode: true, slot: 1, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.rifleInterval, outOfAmmo: false };
      }
      if (closeEnemy && pistol > 0) {
        if (a._weaponSlot !== 2) _switchSlot(G, a, 2);
        return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
      }
      if (res > 0) {
        if (a._weaponSlot !== 1) _switchSlot(G, a, 1);
        if (econ && typeof econ.startReload === 'function') econ.startReload(G, a);
        return { rifleMode: true, slot: 1, reloading: true, needsCover: true, canFire: false, fireInterval: cfg.rifleInterval, outOfAmmo: false };
      }
      if (pistol > 0) {
        if (a._weaponSlot !== 2) _switchSlot(G, a, 2);
        return { rifleMode: true, slot: 2, reloading: false, needsCover: false, canFire: true, fireInterval: cfg.pistolInterval, outOfAmmo: false };
      }
      return { rifleMode: true, slot: a._weaponSlot || 1, reloading: false, needsCover: false, canFire: false, fireInterval: cfg.pistolInterval, outOfAmmo: true };
    }

    function seekCoverForReload(a, dt, threat) {
      if (!a || !threat) return false;
      let cov = findTacticalCoverSpot(a, threat, 5.0);
      if (!cov && global.SKBotBase && typeof global.SKBotBase.pickCoverPeekSpot === 'function') {
        const pk = global.SKBotBase.pickCoverPeekSpot({ G: getG(), M, free, losNow }, a, threat, null, 5.5);
        if (pk) cov = [pk.x, pk.y];
      }
      if (cov && Math.hypot(cov[0] - a.x, cov[1] - a.y) > 0.45) {
        repathToTarget(a, dt, cov[0], cov[1], 'reloadcov:' + (threat.i != null ? threat.i : 'x'), 0.45);
        stepMoveSafe(a, dt, moveSpeed(a), cov[0], cov[1]);
        return true;
      }
      return false;
    }

    function seekAmmoOrMeleeFallback(a, dt, threat) {
      const G = getG();
      if (!a || !isRifleMode()) return null;
      const cfg = _econCfg();
      const totalAmmo = (a._rifleMag | 0) + (a._rifleReserve | 0) + (a._pistolAmmo | 0);
      if (totalAmmo > 0 || (a._credits | 0) >= cfg.ammoCost) return null;
      const pack = (global.SKBotBase && typeof global.SKBotBase.findNearestAmmoPack === 'function')
        ? global.SKBotBase.findNearestAmmoPack({ G, M, free, losNow }, a, 14)
        : null;
      if (pack) {
        repathToTarget(a, dt, pack.x, pack.y, 'ammopack', 0.5);
        stepMoveSafe(a, dt, moveSpeed(a), pack.x, pack.y);
        return 'seek_ammo';
      }
      const lowHp = (a.hp != null && a.maxHp && a.hp / a.maxHp < 0.35);
      if (threat && !lowHp) {
        const d = Math.hypot(threat.x - a.x, threat.y - a.y);
        if (d <= (SKSanity.REACH && SKSanity.REACH.knife ? SKSanity.REACH.knife : 1.5) && (!peer.shotLineBlocked || !peer.shotLineBlocked(a.x, a.y, threat.x, threat.y))) {
          a._aimAng = Math.atan2(threat.y - a.y, threat.x - a.x);
          knife(a, threat);
          return 'melee_hit';
        }
        repathToTarget(a, dt, threat.x, threat.y, 'meleefallback:' + threat.i, 0.5);
        stepMoveSafe(a, dt, moveSpeed(a), threat.x, threat.y);
        return 'melee_chase';
      }
      return null;
    }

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
        if(a.knife>0&&best<=SKTrait.C.knifeReach(a)&&losNow(a.x,a.y,v.x,v.y)&&(!peer.shotLineBlocked||!peer.shotLineBlocked(a.x,a.y,v.x,v.y))&&Math.random()<T.rate*dt&&!peer.knifeBlocked(a,v)){
          a._aimAng=Math.atan2(v.y-a.y,v.x-a.x);
          face();knife(a,v);a._tbCD=T.cd;
          if(G.simMode&&G.simStats)G.simStats.turnKnife=(G.simStats.turnKnife||0)+1;
          return true;
        }
      }
      const canGunTB = isRifleMode() ? canShootWeapon(a) : (a.bullet > 0);
      if(canGunTB&&best<=SKSanity.SHOT.range&&(!peer.shotLineBlocked||!peer.shotLineBlocked(a.x,a.y,v.x,v.y))&&Math.random()<T.rate*dt){
        /* 人类只打"已经怀疑到敢开枪"的人；异形打任何非队友 */
        const kn=bestKnownTarget(a);
        const ok=a.alien?true:(a.suspect===v.i||(kn&&kn.i===v.i)||
          (beliefOf(a,v.i)>=SKTrait.C.shootSus(a)*SHOOT_K));
        if(ok){
          if(isRifleMode()){
            const wsTB=prepareRifleEngage(a,0,v,best);
            if(!wsTB.canFire||(a._aiFireCD||0)>0)return false;
            face();a._aimAng=Math.atan2(v.y-a.y,v.x-a.x);
            fireShot(a,v);a._aiFireCD=wsTB.fireInterval;a._tbCD=T.cd;
            if(G.simMode&&G.simStats)G.simStats.turnShot=(G.simStats.turnShot||0)+1;
            return true;
          }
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
      const canGunPS = isRifleMode() ? canShootWeapon(a) : (a.bullet > 0);
      if(!G||!a||!a.alive||a.downed||a.detained||(a.stunT||0)>0||!canGunPS)return false;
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
      if(d>(SH.range||8)||!losNow(a.x,a.y,p.x,p.y)||(peer.shotLineBlocked&&peer.shotLineBlocked(a.x,a.y,p.x,p.y)))return false;
      const ratio=Math.max(0,Math.min(1,(ps.t-minS)/Math.max(0.5,fullS-minS)));
      if(ps.t<fullS){
        if((a._panicShotCD=(a._panicShotCD||0)-dt)>0)return false;
        a._panicShotCD=SH.panicCheckCD!=null?SH.panicCheckCD:0.4;
        if(Math.random()>=Math.pow(ratio,1.6))return false;
      }
      if(isRifleMode()){
        const wsPS=prepareRifleEngage(a,0,p,d);
        if(!wsPS.canFire||(a._aiFireCD||0)>0)return false;
        a.path=null;a._aimAng=Math.atan2(p.y-a.y,p.x-a.x);
        if(fireShot(a,p)){
          a._aiFireCD=wsPS.fireInterval;
          a._pursuit=null;
          if(G.simMode&&G.simStats)G.simStats.panicShots=(G.simStats.panicShots||0)+1;
          return true;
        }
        return false;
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
        if(!free(nx,ny)||doorBlockedSegment(ox,oy,nx,ny)||_corrSegHits(ox,oy,nx,ny,0.24))return false;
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
        if(!free(nx,ny)||doorBlockedSegment(a.x,a.y,nx,ny)||_corrSegHits(a.x,a.y,nx,ny,0.24))continue;
        let clear=0;
        for(const dist of [0.35,0.75,1.2,1.8,2.5]){
          const lx=a.x+vx*dist, ly=a.y+vy*dist;
          if(free(lx,ly)&&!doorBlockedSegment(a.x,a.y,lx,ly)&&!_corrSegHits(a.x,a.y,lx,ly,0.24))clear++;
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
      findTacticalCoverSpot,
      stepMoveSafe,
      dodgeOrFlee,
      fleeTask,
      turnBack,
      stalkRun,
      pursuitPanicShot,
      gunDodgeStep,
      alienPipeMove,
      isRifleMode,
      canShootWeapon,
      tickEconDecision,
      prepareRifleEngage,
      seekCoverForReload,
      seekAmmoOrMeleeFallback
    };
  }

  global.SKBaseMove = { create };
})(typeof window !== 'undefined' ? window : globalThis);

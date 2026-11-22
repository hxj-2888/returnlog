/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 跨域
 * definedBy : 机制与执行
 * truth     : js/game.js#window.SKV3
 * verify    : 全量门禁 / 蒙特卡洛
 * flag      : F  (F=现行事实 / N=规范裁定)
 * note      : 跨层闭包，档 3 拆分对象（取舍单待裁决）
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * 新返航录 · V3 规则模式（批 V3-合流 · 2026-10-28）
 * -------------------------------------------------------------
 * 职责：   把「11 人类 vs 4 异形」的实时规则作为**原游戏内的一个模式**挂载，
 *          不新开页面、不复制游戏本体；由开始页的按钮调用 SKV3.start() 进入。
 * 不变量： · 只定义 window.SKV3，不改动老引擎的任何状态与 DOM；
 *          · 进入时创建一个全屏 #v3-root 覆盖层，退出即整块移除（老游戏原样还在）；
 *          · 素材全部复用 assets/scene/**（cozy 瓦片 + 家具 + 15 套行走图）；
 *          · 地图来自 js/data/map.js（SKMapData），几何/寻路来自 js/engine/geo.js，零 fetch，file:// 也能跑。
 * 依赖：   assets/scene/cozy/tiles|furniture、assets/scene/crew/crew-01..15.png
 * 状态：   模块内闭包持有 G（单局状态），无全局污染（除 SKV3）。
 * 对外：   window.SKV3 = { start, stop, isOpen }
 * 门禁：   test:site（js 已在白名单）、test:fix（老断言不受影响）
 * ============================================================= */
(function (global) {
  'use strict';
  /* 方案 A · 薄委托收敛（2026-11-04）：以下 25 个是 T2 模块函数的**局部别名**，
     即同一个函数对象的直接引用，不是委托、没有额外调用层。
     原因：跨 script 的全局对象属性查找在渲染循环里会拖低帧率，
     主循环 dt 被钳制后模拟时间落后墙钟（旁观者直线飞行断言会掉到 2.4 格）。
     真源仍是 js/t2/*.js；此处只做局部绑定。 */
  const susOf=SKT2AI.susOf, topSus=SKT2AI.topSus, crimeWindow=SKT2AI.crimeWindow;
  const bodyReported=SKT2Decision.bodyReported, markBodyReported=SKT2Decision.markBodyReported,
        nightMeetLeft=SKT2Decision.nightMeetLeft, seatNo=SKT2Decision.seatNo,
        tagName=SKT2Decision.tagName, tagByName=SKT2Decision.tagByName,
        nameOf=SKT2Decision.nameOf, whenWord=SKT2Decision.whenWord,
        seatIndex=SKT2Decision.seatIndex, parseSpeech=SKT2Decision.parseSpeech;
  const ghostTaskPts=SKT2Space.ghostTaskPts, ghostTaskAllowed=SKT2Space.ghostTaskAllowed,
        GHOST_TASK_CAP=SKT2Space.GHOST_TASK_CAP,
        botDead=SKT2Space.botDead, botHp=SKT2Space.botHp, ready=SKT2Space.ready,
        corridorLampPos=SKT2Space.corridorLampPos, corrJoinsRoom=SKT2Space.corrJoinsRoom,
        pipeTint=SKT2Space.pipeTint, rowForAng=SKT2Space.rowForAng,
        dirAng=SKT2Space.dirAng, workStyle=SKT2Space.workStyle, k1=SKT2Space.k1;
  const stopChatter=SKT2Decision.stopChatter, meetLater=SKT2Decision.meetLater,
        sayStreakOK=SKT2Decision.sayStreakOK;
  const evNow=SKT2AI.evNow, keepSusNight=SKT2AI.keepSusNight, keepCredWhy=SKT2AI.keepCredWhy, keepRelia=SKT2AI.keepRelia, credOf=SKT2AI.credOf, mindReset=SKT2AI.mindReset, evPush=SKT2AI.evPush, susAddBase=SKT2AI.susAdd,
        axisAddT=SKT2AI.axisAddT, trustCert=SKT2AI.trustCert,
        evalAlmost=SKT2AI.evalAlmost, susCut=SKT2AI.susCut, checkAlibi=SKT2AI.checkAlibi, claimWindow=SKT2AI.claimWindow, susAddContradiction=SKT2AI.susAddContradiction, oldQuantifierWouldFire=SKT2AI.oldQuantifierWouldFire, knownOverride=SKT2AI.knownOverride, liveTarget=SKT2AI.liveTarget,
        bestSusTarget=SKT2AI.bestSusTarget, almostFoeOf=SKT2AI.almostFoeOf, almostFriendOf=SKT2AI.almostFriendOf, bestAlmostTarget=SKT2AI.bestAlmostTarget, bestKnownTarget=SKT2AI.bestKnownTarget, evidenceReason=SKT2AI.evidenceReason, affordableAlmostShot=SKT2AI.affordableAlmostShot,
        /* 感知入口（2026-11-05 · 一组读心清零）：只读自己的记忆 / 世界状态 / 公开事件 */
        envEstimate=SKT2AI.envEstimate, audSusEstimate=SKT2AI.audSusEstimate,
        pubAccusers=SKT2AI.pubAccusers, pubSolidAccusers=SKT2AI.pubSolidAccusers,
        publicHeat=SKT2AI.publicHeat, publicInfluence=SKT2AI.publicInfluence,
        /* 2026-11-05 G3：行为序列 / 证言间关系 */
        sequenceCue=SKT2AI.sequenceCue, statementRelation=SKT2AI.statementRelation,
        hypothesisSpread=SKT2AI.hypothesisSpread, hypotheses=SKT2AI.hypotheses;
  /* 2026-11-18：统一身份轴归位（数值在 SKSanity.IDENTITY，函数在 SKT2AI），
     这里只做局部别名绑定 —— 同一个函数对象，无转发层（方案 A 既有手法）。
     2026-11-20 两轴合并：beliefOf 现在是**个人信任分 T 的负端**，
     人类开枪 / 点名 / 投票兜底共用它；T 本身由 trustScore 算（cred 正端 + sus 负端）。 */
  const IDENTITY=SKSanity.IDENTITY,
        hasIdEvidence=SKT2AI.hasIdEvidence, identityPrior=SKT2AI.identityPrior,
        identityAxis=SKT2AI.identityAxis, identityAlien=SKT2AI.identityAlien,
        hostileProb=SKT2AI.hostileProb, trustProb=SKT2AI.trustProb,
        trustScore=SKT2AI.trustScore, credRaw=SKT2AI.credRaw,
        hostileTo=SKT2AI.hostileTo, axisThreat=SKT2AI.axisThreat, beliefOf=SKT2AI.beliefOf;

  /* 2026-11-20 平衡校准旋钮（只作用于本次运行，A/B 用；默认 = 旧口径）：
     人类「自动开枪」门槛 = SKTrait.C.shootSus(a) × SHOOT_K。
     0.8 是 2026-11-20 之前就有的折扣（HEAD 同值），本批没改它；
     暴露成变量只为让 `--shoot` 能在不动源码的前提下做同 seed 对照。
     ⚠ 改这个数会直接改平衡，落地必须带读数与用户裁定，不得当作"顺手校准"。 */
  let SHOOT_K=0.8;
  function shootK(){return SHOOT_K;}

  /* ---- 双分 P1 双写（2026-11-19）----
     旧轴照跑、所有判定仍读旧轴；这里只把每次 sus / cred 的写入**同步镜像**
     到 mind.belief(T) / mind.emo(E) / mind.lock，供 P2 切换前对照。
     真源在 js/t2/trust.js（只读旧轴派生，不新增数值）。 */
  function trustMirror(a,i){
    if(global.SKTrust&&global.SKTrust.dualWrite)global.SKTrust.dualWrite(a,i);
  }
  const susAdd=function(){
    /* 原函数是 (a,i,w,reason,ev) 五参，必须原样转发 —— 少传 ev 会把「目击类」证据
       写成传闻类，跨夜衰减口径就变了（实测门禁 16 条连锁失败）。 */
    const r=susAddBase.apply(null,arguments);
    trustMirror(arguments[0],arguments[1]);
    return r;
  };

  /* 2026-11-15 第一批外提：js/engine/body.js 的 5 个纯函数（方案 A 薄委托，同一函数对象、无转发层）。 */
  const bodyPos=SKBody.bodyPos, bodyHasLoot=SKBody.bodyHasLoot, lootBody=SKBody.lootBody,
        bodyItemsText=SKBody.bodyItemsText, lootText=SKBody.lootText;

  const CSS = global.SKUITemplates.CSS;
  const HTML = global.SKUITemplates.HTML;

  const MAP = global.SKMapData;

  let booted = false;
  let shutdown = null;

  let ROLE_WANT = 'human';
  /* 对局模式（2026-11-21）：classic = 15 人 4 形不互认；trio = 15 人 3 形互认 */
  let GAME_MODE = 'classic';
  /* 开始页传来的本局名单（玩家名 + 14 个 AI 名）。null = 用默认 15 名。 */
  let ROLE_ROSTER = null;
  function start(role, roster, mode) {
    if (booted) return;
    /* 'trio' 作为一键入口：玩家固定异形 + trio 模式（互认只有异形侧能感知） */
    GAME_MODE = (mode === 'trio' || role === 'trio') ? 'trio' : 'classic';
    ROLE_WANT = (role === 'alien' || role === 'trio') ? 'alien'
      : (role === 'spect' ? 'spect' : (role === 'design' ? 'design' : 'human'));
    ROLE_ROSTER = (roster && typeof roster === 'object') ? {
      me: String(roster.me || '').slice(0, 12),
      ai: Array.isArray(roster.ai)
        ? roster.ai.slice(0, 14).map(function (n) { return String(n || '').slice(0, 12); })
        : null
    } : null;
    var pk=document.getElementById('pick'); if(pk) pk.style.display='none';
    booted = true;
    if (!document.getElementById('v3-style')) {
      const st = document.createElement('style');
      st.id = 'v3-style';
      st.textContent = CSS + '\n#v3-root{position:fixed;inset:0;z-index:9999;background:#080A0F}';
      document.head.appendChild(st);
    }
    const root = document.createElement('div');
    root.id = 'v3-root';
    root.innerHTML = HTML;
    if (global.SKConfig) {
      root.querySelectorAll('[data-version]').forEach(function (el) {
        el.textContent = global.SKConfig.version;
      });
    }
    document.body.appendChild(root);
    shutdown = boot();
  }

  function stop() {
    if (shutdown) { try { shutdown(); } catch (e) {} shutdown = null; }
    if (global.SKReplay && global.SKReplay.isOpen && global.SKReplay.isOpen()) global.SKReplay.close();
    const r = document.getElementById('v3-root');
    if (r) r.remove();
    booted = false;
    const pk = document.getElementById('pick');
    if (pk) pk.style.display = '';
  }

  /* ---------------- 素材清单（页面加载即预取，进场前由加载门等待全部就绪） ---------------- */
  /* 加载 / 断网重试 / 大图预缩放（4096→2048→1024→原图）的真源在
     js/engine/assets.js；这里只取同一份引用与清单，不复制实现。 */
  const IMG=SKAssets.IMG;
  const rtImg=SKAssets.rtImg;
  const mapReady=SKAssets.mapReady;
  const loadImg=SKAssets.loadImg;
  const FLOOR={bridge:'cozy/tiles/floor-carpet-blue.png',ecosys:'cozy/tiles/floor-grate.png',
    engine:'cozy/tiles/floor-grate.png',power:'cozy/tiles/floor-steel-vent.png',
    transit:'cozy/tiles/floor-carpet-beige.png',fun:'cozy/tiles/floor-carpet-beige.png',warehouse:'cozy/tiles/floor-steel.png',
    cam:'cozy/tiles/floor-steel-bolts.png',med:'cozy/tiles/floor-lab.png',
    armory:'cozy/tiles/floor-hazard.png'};
  const FURN={table:'table',console:'console',pillar:'locker',tank:'cooler',tree:'plant',
    pond:'rug',machine:'rack',crate:'crate',breaker:'console',sofa:'sofa',chair:'chair',
    bed:'bed',fridge:'fridge',rack:'rack',warehouse_rack:'rack',counter:'table',plate_stack:'table',pot:'console',
    /* 专用 kind（tools/blender-ship.py 家具层）在底图未就绪的兜底路径上的近似替身 */
    reactor:'cryopod',engineblock:'rack',screenwall:'screen',servercab:'locker',
    switchgear:'terminal',transformer:'cooler',shelftall:'rack',pallet:'crate',
    medbed:'bed',ventilator:'terminal',ivstand:'lamp',servicecounter:'desk',
    forklift:'crate',jukebox:'vending',billiard:'table',holoscreen:'screen',gunrack:'rack'};
  /* 2026-11-06 掩体重构 v2：61 个「房间专属 kind」→ 就近的俯视 sprite。
     R7 的「不跨舱复用」是 **3D 贴图**口径；2.5D 只有一套俯视家具图，按**形状**映射，
     不按舱室。值必须落在 FURN 已加载的 sprite 集合里，否则会白加载一张不存在的图。
     新增 kind 时在这里补一行，别回退成 `||'crate'` 那种静默兜底。 */
  const FURN_V2={
    bridge_table:'table',bridge_column:'locker',bridge_sideboard:'table',bridge_chair:'chair',
    bridge_navconsole:'console',bridge_recorddesk:'table',bridge_holoscreen:'screen',
    cam_codecrack:'rack',cam_archivebox:'crate',cam_screenwall:'screen',
    cam_servercab:'locker',cam_opsdesk:'console',
    ecosys_tree:'plant',ecosys_oxygen:'cooler',ecosys_shrub:'plant',ecosys_pond:'rug',
    ecosys_tank:'cooler',ecosys_growrack:'rack',ecosys_irrigation:'console',ecosys_climate:'console',
    power_gauge:'console',power_switchgear:'terminal',power_transformer:'cooler',power_breakerbank:'console',
    transit_drinkbar:'vending',transit_trayreturn:'table',transit_diningtable:'table',
    transit_servicecounter:'desk',transit_platecart:'table',
    fun_jukebox:'vending',fun_gametable:'table',fun_stool:'chair',fun_coffeetable:'table',
    fun_arcade:'rack',fun_racer:'rack',fun_sofa:'sofa',
    engine_toolbench:'table',engine_fusepanel:'console',engine_reactor:'cryopod',
    engine_cylinder:'rack',engine_partscart:'crate',engine_compressor:'rack',
    med_surgery:'table',med_monitor:'terminal',med_ventilator:'terminal',med_bed:'bed',
    med_medcab:'fridge',med_sterilizer:'fridge',med_supplycart:'table',
    armory_workbench:'table',armory_vise:'rack',armory_targetlane:'rack',armory_gunrack:'rack',
    armory_ammocrate:'crate',armory_issuedesk:'desk',
    warehouse_rack_west:'rack',warehouse_rack_east:'rack',warehouse_terminal:'console',
    warehouse_pallet:'crate',warehouse_packbench:'table',warehouse_receiving:'table'};
  const furnSprite=k=>FURN_V2[k]||FURN[k]||'crate';
  function preloadSceneAssets(){
    /* 大图先发：base/hull 是加载页的主要耗时，先占队列再补小图 */
    loadImg('base','v4/base-lit.png');
    loadImg('hull','v4/hull-deck.png');
    loadImg('door','v4/tex/door-panel.png');
    for(const k in FLOOR) loadImg('fl_'+k,FLOOR[k]);
    const FSET=new Set(Object.values(FURN));
    for(const f of FSET) loadImg('fu_'+f,'cozy/furniture/'+f+'.png');
    for(let i=1;i<=15;i++) loadImg('cr_'+i,'crew/crew-'+String(i).padStart(2,'0')+'.png');
    /* 设施 2.5D 贴图（tools/gen-facility-sprites.py · SDXL 出图 + 统一调色抠图）：
       与 Blender 底图共用同一套冷暗配色；未就绪时 drawFacilities 自动回退到
       原来的 Canvas 造型，file:// 冷启动也不会出现空白设施。 */
    loadImg('fx_medbot','v4/facility/medbot.png');
    loadImg('fx_secbot','v4/facility/secbot.png');
    /* 特效贴图（tools/gen-facility-sprites.py --fx · 纯黑底 + 加色混合）：
       完成任务 = 全息完成光环 / 维修 = 焊花。没就绪时 drawFx 自动回退矢量画法。 */
    loadImg('fx_task','v4/facility/fx-task.png');
    loadImg('fx_weld','v4/facility/fx-weld.png');
    loadImg('fx_arc','v4/facility/fx-arc.png');
    /* 补给站：tools/blender-fx.py 用 Blender 渲染（SDXL 材质 + 与底图同一台相机/同一套灯）。
       fx-weld / fx-arc 是 2×2 图集（4 帧），fx-task 是单帧。 */
    loadImg('tool_wrench','v4/facility/tool-wrench.png');
    /* 电闸拉杆（2026-11-20 用户裁定「拉电闸做一个专门的动画，就和电路维修一样」）：
       千问本地模型出图 → 白底抠图 → breaker-lever.png。拉闸/合闸时随进度扳动，
       与 tool_wrench 同一套「放大工具贴图 + 火花 + 进度弧」表现，未就绪时回退矢量画法。
       2026-11-22：该图尚未出图入仓，登记为可选贴图 —— 缺图只走矢量回退，不再卡住加载门。
       出图落盘到 assets/scene/v4/facility/breaker-lever.png 后自动生效，无需改代码。 */
    SKAssets.loadOptional('tool_breaker_lever','v4/facility/breaker-lever.png');
    loadImg('fx_supply_ammo','v4/facility/supply-ammo.png');
    loadImg('fx_supply_med','v4/facility/supply-med.png');
    /* 通风管道口（2026-11-10 写实版）：千问出百叶风口贴图 + Blender 渲染 8 舱精灵，
       边圈按 PIPE_TINT 舱室配色；不再矢量直接画。冷启动未加载完时回退暗色矩形不留白。 */
    for(const q of MAP.pipes) loadImg('pipe_'+q.room,'v4/facility/pipe-port-'+q.room+'.png');
    /* 监控台 / 电闸的贴图不再进运行时：它们的本体由 Blender 底图烘出来，
       面板与屏幕材质走 assets/scene/v4/tex/facility-*.png（见 tools/blender-ship.py）。
       assets/scene/v4/facility/monitor.png / breaker.png 保留为素材库。 */
  }
  if (!/[?&]test\b/.test(location.search)) preloadSceneAssets();  /* 真实入口页加载即预取；?test 保持开局取图，避免门禁抖动 */
  function boot() {
    'use strict';
    /* 夜晚时长：120 → 100 → 90 → **75 秒**（2026-11-02 节奏批）。
       会议不再从夜晚时间里扣（会议期间夜里时钟暂停），而且每夜最多 2 场会议，
       所以这 75 秒是**纯干活时间** —— 一次任务 12 秒站桩 + 走过去，
       一个夜大概够做完 2~3 个任务。
       2026-11-03：数值搬到 SKSanity.NIGHT.len（**没改数**），蒙特卡洛报告要从纯模块读配置。 */
    const M=MAP, NIGHT=SKSanity.NIGHT.len;
    /* ?test / ?test&randomseat：门禁探针模式 —— 小游戏自动解题，不弹遮罩。
       ?test&mini：跳过开局会议但**保留**小游戏遮罩，用来试玩/验证接入路径。 */
    const TEST_RUN=/[?&]test\b/.test(location.search)&&!/[?&]mini\b/.test(location.search);
    let SIM_RUN=false;   /* 批量模拟：跳过渲染/HUD/音效/自动不变量，只跑对局逻辑 */
    const TEST=/[?&]test\b/.test(location.search);
    if (TEST) preloadSceneAssets();
    /* ?test&randomseat：门禁探针专用 —— 仍跳过开局会议，但**不固定席位**，
       用来验证"每局随机"这条真实路径。普通 ?test 仍固定 0 号，保证夹具稳定。 */
    const TEST_SEAT_RANDOM=TEST&&/[?&]randomseat\b/.test(location.search);
    const DEV0=/[?&#]dev\b/.test(location.search+location.hash);
    const STRICT=/[?&]strict\b/.test(location.search);
    
    /* ---------------- 几何 / 寻路（js/engine/geo.js） ---------------- */
    const {
      CW, GS, GW, GH,
      inPoly, d2seg, inCorr, roomAt, free, nearestFree,
      pathClear, smoothPath, astar, idx, segX, los, losWalls,
    } = global.SKGeo;
    
    /* ---------------- 状态 ---------------- */
    /* 15 个默认席位名的唯一真源：js/data/names.js#SKNames.DEFAULT。
       开始页可改玩家名与 14 个 AI 名，但**默认名单只在这里读一次**，不复制副本。 */
    const NAMES=global.SKNames.DEFAULT;
    let G;
    /* A/B 对照开关：还原 2026-11-05 及更早的模拟口径（讨论发言不执行）。
       模块级变量，不随 newGame 重建 G 而丢失。默认关。 */
    let SIM_NO_DISCUSS=false;
    /* 门禁探针：只影响**下一次** newGame（席位 / 名单），用完即清，不污染后续夹具。 */
    let SEAT_FORCE=null, ROSTER_FORCE=null;
    /* 医疗无人机每夜充电次数（每救 1 人扣 1 次）：只在这里改 */
    const MEDBOT_CHARGES=2;
    /* 15 个席位的名字：玩家名放在 meIdx，其余 14 席填 AI 名；默认名兜底，保证唯一。
       meIdx < 0 = 旁观局（没有玩家席位），15 席全是 AI。 */
    function buildSeatNames(roster, meIdx){
      const meName=String((roster&&roster.me)||NAMES[0]).trim().slice(0,12)||NAMES[0];
      const ai=[];
      const add=n=>{
        n=String(n==null?'':n).trim().slice(0,12);
        if(n&&n!==meName&&ai.indexOf(n)<0)ai.push(n);
      };
      ((roster&&Array.isArray(roster.ai))?roster.ai:NAMES.slice(1)).forEach(add);
      /* 自定义名不够 14 个时用默认名补齐（add 内部已去重、已排除玩家名）。
         旁观局需要 15 个 AI 名，默认名正好少一个（玩家名被排除），用备选池补第 15 席。 */
      NAMES.forEach(n=>{if(n!==meName)add(n);});
      ((global.SKNames&&global.SKNames.EXTRA)||[]).forEach(add);
      const out=new Array(NAMES.length);
      if(meIdx>=0)out[meIdx]=meName;
      let k=0;
      for(let i=0;i<out.length;i++){
        if(i===meIdx)continue;
        out[i]=ai[k++]||('席位'+(i+1));
      }
      return out;
    }
    function newGame(){
      const keepDev=G?!!G.dev:DEV0;
      clearInterval(meetingTick);
      stopChatter();
      document.getElementById('meet').classList.add('hide');
      /* 模板选择记忆挂在 DOM 上，会跨局存活；新局必须清掉，否则上一局选中的
         对象会被当成"本场已选"，占位与「先选对象」保护都失效。 */
      const tplSel=document.getElementById('m-tpl-target');
      if(tplSel)tplSel.__meetSeq=-1;
      /* 席位随机（2026-11-05）：玩家不再固定 01。?test 固定 0，保证门禁夹具稳定；
         旁观局没有玩家席位，沿用旧口径（0 号不排异形）以保持 1000 局基线可比。 */
      const roster=ROSTER_FORCE||(TEST?null:ROLE_ROSTER);
      const meIdx=ROLE_WANT==='spect'?-1:(SEAT_FORCE!=null?SEAT_FORCE:
        ((TEST&&!TEST_SEAT_RANDOM)?0:Math.floor(Math.random()*NAMES.length)));
      const seatNames=buildSeatNames(roster,meIdx);
      const MODE=(SKSanity.MODE&&SKSanity.MODE[GAME_MODE])||{aliens:4,matesKnown:false};
      const N_ALIEN=MODE.aliens||4;
      const aliens=new Set();
      if(ROLE_WANT==='alien'&&meIdx>=0)aliens.add(meIdx);
      if(ROLE_WANT==='spect'){
        while(aliens.size<N_ALIEN)aliens.add(1+Math.floor(Math.random()*14));
      }else{
        const avoid=(ROLE_WANT==='human'||ROLE_WANT==='design')?meIdx:-1;
        while(aliens.size<N_ALIEN){
          const i=Math.floor(Math.random()*NAMES.length);
          if(i===avoid)continue;
          aliens.add(i);
        }
      }
      const pts=M.points.map((p,i)=>i);
      const hardPts=pts.filter(i=>M.points[i].kind==='hard');
      const normalPts=pts.filter(i=>M.points[i].kind==='normal');
      const agents=seatNames.map((n,i)=>({
        i,name:n,alien:aliens.has(i),x:0,y:0,path:null,sp:0,
        /* 性格轴（局内固定）：激进更敢出刀/开枪/投票，谨慎更爱弃权，社交更爱辩护跟票，
           好奇更爱搜尸。系数一律走 SKTrait.C，业务代码不写魔法数。
           异形天生偏激进（aggr 保底 60）：它们没有投票压力，胆量就是生存方式；
           不补偿的话性格化之后异形会被人类的「敢投票」打到 26% 胜率（实测）。 */
        trait:(()=>{const t=SKTrait.roll();if(aliens.has(i))t.aggr=Math.max(t.aggr,60);return t;})(),
        alive:true,downed:false,downAt:0,downSeq:0,reported:false,reportNight:0,reportSeq:-1,
        detained:false,detainedT:0,
        tasks:[hardPts[Math.floor(Math.random()*hardPts.length)]]
          .concat(shuffle(normalPts.slice()).slice(0,3)),
        tIdx:0,doing:0,progress:0,qual:0,qualPending:0,_q3:false,_q5:false,bullet:0,medkit:0,
        knife:1,think:0,target:null,_tgtPos:null,_stalkPos:null,
        /* 幽灵 / 尸体 / 拖拽 / 搜查 */
        /* talkN：实际说出口的台词数（可观察的行为史，不是性格轴） */
        talkN:0,
        ghost:false,ghostPts:0,deathCause:null,deathAt:0,deathRoom:null,deathX:null,deathY:null,
        killedBy:null,bodyX:null,bodyY:null,bodyGone:false,bodyMoved:false,
        downX:null,downY:null,downRoom:null,woundCause:null,draggedBy:null,searched:false,
        drag:null,redT:0,rushT:0,stunT:0,_dragSnd:0,_dragAiT:0,_hideSpot:null,_hideRoom:null,_hideCD:0,_hides:0,
        _lightGo:false,_pipePlan:null,_pipeSeeks:0,_secAvoidT:0,_botCD:0,
        _killBody:null,_killAt:0,_killDecided:true,_reportPlan:null,
        _avoid:{},_fleeT:0,_fleeFrom:null,_pathCD:0,_alienTaskN:0,
        /* 伪装只有冷却与抑制位两条闸（2026-11-03）：_fakeCD 演完 18 秒不再演、
           _lastFake 记"上一个演出点"用于重复演风险、_noFake 是调试/门禁的显式开关。
           历史上这里是 _fakeN/_fakeTaskN/_fakeBreakerN 三个"每夜 1 次"计数器。 */
        _fakeKind:null,_fakeCD:0,_lastFake:null,_noFake:false,
        /* 贵信号（真修 / 真救）代价太大，各夜最多一次；假动作不设每夜上限，只靠 cooldown */
        _realFixN:0,_realReviveN:0,
        _alienTaskTotal:0,_supportGoal:null,_lootMem:{},
        /* 表现层：动作 / 工作计时 / 夜间见闻（会议发言要用真实事实） */
        act:null,_rest:0,_delay:2+Math.random()*6,_fxT:0,
        nRoom:null,nSeen:{},nTask:null,nTaskRoom:null,accuse:null,_lie:null,
        _taskPt:null,_reportT:0,_reportGo:null,_sawBody:null,
        /* 报告是有限资源（2026-11-02）：全局 2 次，玩家与 AI 同一额度。
           用光之后要么等别人报，要么放弃这一具尸体。 */
        reportLeft:(global.SKSanity&&SKSanity.MEET?SKSanity.MEET.reportsPerAgent:2),
        /* 认知层：只记录自己看见/听见/搜查到的事实，不保存身份答案。
           mates 只由目击异形专属行为推断，不是系统下发的队友表。 */
        mind:null,mates:{}
      }));
      for(const a of agents)mindReset(a);
      // 出生：15 人全部在中央会议室，异形混在人群里
      const br=M.rooms.find(r=>r.id==='bridge');
      for(const a of agents){
        const p=randIn(br); a.x=p[0]; a.y=p[1];
      }
      /* 旁观局没有玩家席位，G.me 只是历史占位（0 号），不参与发言/投票。 */
      const me=agents[meIdx<0?0:meIdx];
      /* ---- 领袖型玩家（2026-11-01）----
         约 1/4~1/5 的对局里会出现一个"爱指挥"的人：给全队下指令、做总体安排。
         **不预先判定阵营** —— 他可能是人类，也可能是异形在带节奏，这才是好玩的地方。
         只有 soc 轴够高的人才可能被选中，避免"最孤僻的人突然指挥全场"。 */
      let leader=null;
      if(Math.random()<SKSanity.LEADER.chance){
        /* 玩家要异形时，不能自己当领袖（其余阵营都可能当，包括人类异形混在人群里） */
        const pool=agents.filter(a=>a!==me||ROLE_WANT!=='alien')
          .filter(a=>(a.trait.soc||50)>=SKSanity.LEADER.minSoc);
        if(pool.length)leader=pool[Math.floor(Math.random()*pool.length)].i;
      }
      /* 号召力（2026-11-03 用户裁定）：每局抽一次，重尾、两端不截断 ——
         可能一个人都不听，也可能全船都听。没有领袖时为 0（不影响任何人）。 */
      const leaderCharisma=leader==null?0:SKSanity.rollCharisma(Math.random);
      G={agents,me,mode:GAME_MODE,leader,leaderCharisma,night:1,t:NIGHT,prog:0,over:null,overWhy:'',meet:null,
         priorT:null,priorTPrev:null,
         /* pointDone：任务点 → 最近一次被完成的模拟时刻。异形"假装做任务"要避开
            已经被人做过的点（重复劳动本身就是破绽，见 SKSanity.DISGUISE.risk.donePoint）。 */
         pointDone:{}, terminator:false, revealAll:false,
         /* 本局台词去重（pickLine 用）：键是模板，值是说过几次 */
         lineUsed:{},
         lit:{},litBase:{},roomOut:{},blackout:false,vis:null,fogOn:true,camMode:'follow',fx:[],waves:[],clickFx:null,lightState:0,
         corrLit:true,paused:false,pauseAt:0,pauseMeet:false,taskKey:'',camView:false,pipePick:null,powerFixed:false,
         secbotUsed:false,secbotUses:0,secbotDead:false,medbotUsed:false,medbotDead:false,medbotT:0,medbotCD:0,secbotT:0,
         medbotTarget:null,supplyCD:{ammo:0,med:0},
         medbotLeft:MEDBOT_CHARGES,botHp:{secbot:2,medbot:1},secCatch:null,
         _evo2Done:false,_evo1Done:false,
         bots:null,jailPos:null,
        /* 本夜已成功拉断电闸的次数（决定下一次拉闸要站多久：3/6/9/9…），每夜重置 */
        breakerPulls:0,
         dmg:[],sabPick:null,sabTarget:null,aiReportUsed:false,evSeq:0,
         /* 2026-11-07 用户裁定：异形幽灵的「正统破坏」全局仅限发动一次，必定发动。 */
         alienGhostSabUsed:false,
        /* 本夜已开的夜晚会议场数（上限见 SKSanity.MEET.perNight） */
        nightMeets:0,
         drag:null,inspect:null,wheel:null,dev:keepDev,gfx:{coverFlashes:0,dashedBorders:0,knifeRings:0,crewDrawn:0},
         spectMode:(ROLE_WANT==='spect'),spect:null,
        /* 设计者纯净模式（2026-11-09）：只验地图与任务点的静态沙盒。
           世界不推进（夜钟/AI/会议/结算全停），15 席位不绘制，
           本人按幽灵口径穿墙飞行，26 个任务点与 8 个管道口全部开放交互。 */
         designMode:(ROLE_WANT==='design'),
         events:[],frames:[],playT:0,_frameAcc:0,
        /* 局内统计（2026-10-31）：医疗无人机救治 / 医疗包施救 / 幽灵任务 / 幽灵修故障。
           只累加、不参与任何判定，供结束页与复盘报告读取。 */
        stats:{medbotRevives:0,medkitRevives:0,ghostTasks:0,ghostFixes:0},
         inv:{runs:0,checks:0,fails:[],warned:{},lastTag:''},devAt:0};
      G.aimX=me.x+1; G.aimY=me.y;
      logEvent('game_start',{night:1});
      recordFrame();
      if(G.spectMode){
        /* 第 16 人旁观者：不在 15 个席位里，只是一台高速全知的幽灵相机 */
        const p=randIn(br);
        G.spect={x:p[0],y:p[1],path:null,moving:false,dir:'down'};
        G.fogOn=false;
      }
      if(G.designMode){
        /* 设计者局：无迷雾全览，人停在中央会议室（离 26 个任务点与 8 个管道口都最近）。
           席位与阵营照常建（15 席 / 4 异形 / 11 人类），只是不画也不动 ——
           这样 _t.inv() 与既有夹具的口径不会被这个模式带偏。 */
        G.fogOn=false;
        const p=randIn(br);
        me.x=p[0]; me.y=p[1]; me.path=null; me.moving=false;
        /* 默认铺满全船（与旁观/DEV 的「全知总览」同一镜头）：设计者是来验整张地图的，
           21 格跟随近景一屏只装得下 1/5 船宽。C 仍可切回跟随近景。
           newGame 尾部本来不 resize，这里设完 camMode 必须补一次，否则 VIEW 不更新。 */
        G.camMode='map';
        resize();
      }
      resetBots();
      G.doors=buildDoors();
      /* 2026-11-01：不再指定拉闸手 —— 拉闸/破坏由异形行为效用表（alienPlan）决定，
         谁顺路谁价值高谁做。专属角色全部取消。 */
      refreshLight();
      document.getElementById('end').classList.add('hide');
      document.getElementById('body').classList.add('hide');
      document.getElementById('cam').classList.add('hide');
      document.getElementById('pipe').classList.add('hide');
      document.getElementById('sabot').classList.add('hide');
      document.getElementById('wheel').classList.add('hide');
      document.getElementById('dragtag').classList.add('hide');
      const pe=document.getElementById('pause'); if(pe)pe.classList.add('hide');
      syncDevUi();
      /* 设计者局连相位时钟都不建：夜钟不走是模式定义的一部分，
         不留一个"建了但不用"的 phase 给暂停补偿/门禁去猜。 */
      if(G.designMode){
        G.t=NIGHT;
      }else if(TEST){
        G.t=NIGHT;
        G.phase=SKClock.newPhase('night',performance.now(),NIGHT*1000);
      }else setTimeout(()=>openMeeting('pre',null,null),60);
      /* 门禁探针一次性：下一局回默认口径。 */
      SEAT_FORCE=null; ROSTER_FORCE=null;
      recomputePrior();
      /* 2026-11-21 用户裁定：trio 模式开局三人互认（只写私有 mates，不进 T/E、不写 known） */
      if(MODE.matesKnown){
        const alienList=agents.filter(a=>a.alien&&a.alive);
        for(const a of alienList){
          a.mates=a.mates||{};
          for(const b of alienList){
            if(b===a)continue;
            a.mates[b.i]={t:0,kind:'pact'};
          }
        }
      }
    }
    function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
    function randIn(r){
      /* 2026-11-19 A12：取点内缩 ≥2.2 格，不再把「贴墙 / 房间四角」当合法目标。
         这是全仓所有空闲取点的公共入口，改这一处即可同时修掉出生点、
         幽灵游荡、避人反打点贴墙的老毛病。 */
      const x0=r.rect[0],y0=r.rect[1],w=r.rect[2],h=r.rect[3];
      const inset=Math.min(2.2,w/4,h/4);
      for(let k=0;k<200;k++){
        const x=x0+inset+Math.random()*Math.max(.2,w-inset*2);
        const y=y0+inset+Math.random()*Math.max(.2,h-inset*2);
        if(free(x,y)&&inPoly(x,y,r.poly))return[x,y];
      }
      return nearestFree(x0+w/2,y0+h/2);
    }

    /* ---------------- 尸体 / 幽灵的公共查询 ---------------- */
    /* 濒死（还活着）用本人坐标；已死亡用固定的 bodyX/bodyY —— 幽灵可以飘走，
       尸体留在原地，所以这两套坐标必须分开。驱逐没有尸体。 */
    /* 尸体位置一律直接用 bodyPos()：历史上的两个包装（bodyPresent / nearestBody）
       只服务玩家且没有任何调用点，已删。 */
    function roomIdAt(x,y){
      const r=roomAt(x,y); if(r)return r.id;
      return inCorr(x,y)?'corridor':'unknown';
    }
    function roomNameById(id){
      if(id==='corridor')return '走廊';
      if(id==='unknown')return '船体未知区域';
      const r=M.rooms.find(q=>q.id===id); return r?r.name:'未知位置';
    }
    /* 名字 → id（台词/口供里说的是中文名，判定必须回到 id；见 alibiOf 的注释）。
       `accuseWhy.room` 历史上有两种写法：真目击存的是 **id**，异形伪证存的是**中文名**，
       所以这里两个都认，避免又一处"用名字去撞 id"的错。 */
    function roomIdOfName(name){
      if(name==null)return null;
      if(name==='走廊'||name==='corridor')return 'corridor';
      const byId=M.rooms.find(q=>q.id===name);
      if(byId)return byId.id;
      const byName=M.rooms.find(q=>q.name===name);
      return byName?byName.id:null;
    }
    function roomNameAt(x,y){ return roomNameById(roomIdAt(x,y)); }
    /* 全船只在这 4 个舱室有管道口：任何“在 X 钻管道”的说法都必须落在这些房间，
       否则就是物理上不可能的口供（生成端不编、解析端要能拆穿）。 */
    function pipeRoomIds(){
      const out=[];
      for(const q of M.pipes)if(out.indexOf(q.room)<0)out.push(q.room);
      return out;
    }
    function isPipeRoom(id){ return !!id&&M.pipes.some(q=>q.room===id); }
    function causeName(c){
      return {knife:'刀伤',shot:'枪伤',bled:'失血过多',vote:'被驱逐出舱'}[c]||'未知';
    }
    /* 断言用：站位判定给 0.75 格容差（路径终点、贴墙走位都不算违规） */
    function walkableNear(x,y){
      if(free(x,y))return true;
      for(const r of [0.3,0.55,0.8]){
        for(let i=0;i<8;i++){
          const t=i/8*Math.PI*2;
          if(free(x+Math.cos(t)*r,y+Math.sin(t)*r))return true;
        }
      }
      return false;
    }
    function nearPipeXY(x,y){
      for(const q of M.pipes) if(Math.hypot(q.x-x,q.y-y)<1.8)return true;
      return false;
    }

    /* ---------------- 自动门 ----------------
       每个房间门口一扇：房间 door 数据 + 走廊端点配对。没人时闭合，
       有活人进入 3 格内自动滑开；关门后同时阻挡移动与视线。 */
    /* 方案 A 第一批：空间与资源域常量已外提到 js/t2/space.js（数值一个未改），
       此处保留同名局部别名，下游代码无需改动。 */
    const DOOR_OPEN_R=SKT2Space.DOOR_OPEN_R, DOOR_CLOSE_R=SKT2Space.DOOR_CLOSE_R,
          DOOR_SPEED=SKT2Space.DOOR_SPEED, DOOR_W=SKT2Space.DOOR_W, DOOR_PASS=SKT2Space.DOOR_PASS,
          DOOR_SCAN_TIME=2.5;
    function buildDoors(){
      const out=[];
      for(const c of M.corridors){
        const ends=[[0,c.a],[c.pts.length-1,c.b]];
        for(const [ei,rid] of ends){
          const r=M.rooms.find(q=>q.id===rid); if(!r)continue;
          const p=c.pts[ei];
          let best=null,bd=1e9;
          for(const d of r.doors){
            const axis=d[0],v=d[1],horiz=(axis==='t'||axis==='b');
            if(horiz){
              const wy=axis==='t'?r.rect[1]:r.rect[1]+r.rect[3];
              if(Math.abs(p[1]-wy)>0.01)continue;
              const dd=Math.abs(v-p[0]);
              if(dd<bd){bd=dd;best=d;}
            }else{
              const wx=axis==='l'?r.rect[0]:r.rect[0]+r.rect[2];
              if(Math.abs(p[0]-wx)>0.01)continue;
              const dd=Math.abs(v-p[1]);
              if(dd<bd){bd=dd;best=d;}
            }
          }
          if(!best)continue;
          const horiz=best[0]==='t'||best[0]==='b';
          const x=horiz?best[1]:(best[0]==='l'?r.rect[0]:r.rect[0]+r.rect[2]);
          const y=horiz?(best[0]==='t'?r.rect[1]:r.rect[1]+r.rect[3]):best[1];
          out.push({id:c.id+':'+rid,x,y,horiz,w:DOOR_W,open:0,target:0,scanT:0,
            x1:horiz?x-DOOR_W/2:x,y1:horiz?y:y-DOOR_W/2,
            x2:horiz?x+DOOR_W/2:x,y2:horiz?y:y+DOOR_W/2});
        }
      }
      return out;
    }
    function doorScanRule(d){
      if(!G)return false;
      if(G.lightState===2)return true;
      const dRoom=String(d.id||'').split(':').pop();
      return !!(G.roomOut&&G.roomOut[dRoom]>0);
    }
    function doorTick(dt){
      if(!G||!G.doors||G.meet||G.over)return;
      for(const d of G.doors){
        const dRoom=String(d.id||'').split(':').pop();
        /* 2026-11-22 用户裁定：终结者时刻除中央会议室（bridge）外，其他舱门永久关闭 */
        if(G.terminator&&dRoom!=='bridge'){
          d.scanT=0;d.target=0;
        }else{
          /* 2026-11-21/22：全船断电或该舱被破坏断电时，这扇门同样要走 2 秒红光安检扫描 */
          const scanRule=doorScanRule(d);
          let busy=false;
          /* 扫描/关门用更大的半径做滞回，避免站在门口时门反复开合 */
          const range=scanRule?DOOR_CLOSE_R:(d.open>0.02?DOOR_CLOSE_R:DOOR_OPEN_R);
          for(const a of G.agents){
            if(!a.alive||a.downed||a.detained)continue;
            if(Math.hypot(a.x-d.x,a.y-d.y)<range){busy=true;break;}
          }
          if(!scanRule){
            d.scanT=0;
            d.target=busy?1:0;
          }else if(!busy){
            d.scanT=0;
            d.target=0;
          }else{
            d.scanT=Math.min(DOOR_SCAN_TIME,(d.scanT||0)+dt);
            d.target=d.scanT>=DOOR_SCAN_TIME?1:0;
          }
        }
        const prev=d.open;
        if(d.open<d.target)d.open=Math.min(d.target,d.open+dt*DOOR_SPEED);
        else if(d.open>d.target)d.open=Math.max(d.target,d.open-dt*DOOR_SPEED);
        if((prev<1&&d.open>=1)||(prev>0&&d.open<=0))doorAutoSound(d);
      }
    }
    function doorAutoSound(d){
      if(!G||G.camView||G.over)return;
      /* 门声对附近 AI 始终可听；玩家音量才按距离裁剪 */
      aiHear('door',d.x,d.y,7);
      SND.doorAuto(SND.volAt(d.x,d.y,0.85));
    }
    function doorBlockedSegment(x1,y1,x2,y2){
      if(!G||!G.doors)return false;
      for(const d of G.doors){
        if(!segX([x1,y1],[x2,y2],[d.x1,d.y1],[d.x2,d.y2]))continue;
        if(G.terminator&&String(d.id||'').split(':').pop()!=='bridge')return true;
        /* 断电/破坏期间：门都要完成 2.5 秒扫描才放行 */
        if(doorScanRule(d)&&(d.scanT||0)<DOOR_SCAN_TIME)return true;
        if(d.open>DOOR_PASS)continue;
        return true;
      }
      return false;
    }
    function losNow(x1,y1,x2,y2){
      if(!los(x1,y1,x2,y2))return false;
      if(!G||!G.doors)return true;
      for(const d of G.doors){
        const locked=G.terminator&&String(d.id||'').split(':').pop()!=='bridge';
        if(!locked&&d.open>DOOR_PASS)continue;
        if(segX([x1,y1],[x2,y2],[d.x1,d.y1],[d.x2,d.y2]))return false;
      }
      return true;
    }
    /* 门禁/调试用：检查硬掩体是否留下窄夹缝或掩体制造的尽端死路 */
    function coverAudit(){
      const gaps=[],dead=[];
      const rectGap=(a,b)=>{
        const dx=Math.max(a.x-(b.x+b.w),b.x-(a.x+a.w),0);
        const dy=Math.max(a.y-(b.y+b.h),b.y-(a.y+a.h),0);
        return Math.hypot(dx,dy);
      };
      for(let i=0;i<M.cover.length;i++)for(let j=i+1;j<M.cover.length;j++){
        const a=M.cover[i],b=M.cover[j]; if(a.room!==b.room)continue;
        const g=rectGap(a,b);
        /* 2026-11-06：阈值从「>0」改为「≥0.55」。0.55 格以下在网格里根本站不下人
           （free() 是 GS 采样 + 掩体 0.12 内缩），属于**有意成组**（椅子贴桌、推车贴墙），
           不是“看着能过其实过不去”的陷阱；旧阈值是为散点布局写的。 */
        /* 同一功能分区（zone）里的两件道具是**成组摆放**（圆桌+议席、两连记录台），
           它们之间的缝是设计出来的，不是“看着能过其实过不去”的陷阱。
           只有跨分区 / 无分区信息的缝才继续算问题。 */
        const sameZone=!!(a.zone&&b.zone&&a.zone===b.zone);
        if(g>=0.55&&g<1.2&&!sameZone)gaps.push({room:a.room,a:a.label,b:b.label,gap:+g.toFixed(2)});
      }
      const wallGap=(c,w)=>{
        const pts=[[c.x,c.y],[c.x+c.w,c.y],[c.x+c.w,c.y+c.h],[c.x,c.y+c.h]];
        let best=1e9;
        for(const p of pts)best=Math.min(best,d2seg(p[0],p[1],w[0][0],w[0][1],w[1][0],w[1][1]));
        for(const p of w){
          const dx=Math.max(c.x-p[0],p[0]-(c.x+c.w),0);
          const dy=Math.max(c.y-p[1],p[1]-(c.y+c.h),0);
          best=Math.min(best,Math.hypot(dx,dy));
        }
        return best;
      };
      for(const c of M.cover)for(const w of M.walls){
        const g=wallGap(c,w);
        if(g>0.2&&g<1.2)gaps.push({room:c.room,cover:c.label,wall:true,gap:+g.toFixed(2)});
      }
      const nearCover=(x,y)=>M.cover.some(c=>x>=c.x-.75&&x<=c.x+c.w+.75&&y>=c.y-.75&&y<=c.y+c.h+.75);
      for(let gy=1;gy<GH-1;gy++)for(let gx=1;gx<GW-1;gx++){
        const x=(gx+.5)*GS,y=(gy+.5)*GS;
        if(!free(x,y))continue;
        const room=roomAt(x,y); if(!room)continue;
        let nb=0;
        if(free(x+GS,y))nb++; if(free(x-GS,y))nb++;
        if(free(x,y+GS))nb++; if(free(x,y-GS))nb++;
        if(nb<=1&&nearCover(x,y))dead.push({room:room.id,x:+x.toFixed(1),y:+y.toFixed(1),nb});
      }
      return {gaps,dead};
    }

    /* ---------------- 断言层 / DEV ----------------
       2026-11-06 用户裁定：**游戏运行时不再自动跑断言**。
       这里只保留门禁/DEV 的显式探针 `_t.inv()`；失败只报，不修状态（修状态会掩盖 bug）。
       ?strict 下探针仍会抛错。 */
    function runInvariants(tag){
      if(SIM_RUN)return null;
      const inv=global.SKInvariants;
      if(!inv||!G)return null;
      let r;
      try{
        r=inv.check(G,{M:M,NIGHT:NIGHT,winPts:WIN_PTS,roomAt:roomAt,inCorr:inCorr,free:free,
          walkableNear:walkableNear,nearPipe:nearPipeXY,bodyPos:bodyPos});
      }catch(err){
        r={checks:0,fails:[{code:'EX',msg:String((err&&err.message)||err)}]};
      }
      G.inv.runs++; G.inv.checks+=r.checks; G.inv.lastTag=tag;
      const now=performance.now();
      for(const f of r.fails){
        const key=f.code+'|'+f.msg;
        if(now-(G.inv.warned[key]||0)>4000){
          G.inv.warned[key]=now;
          console.warn('[invariant]',tag,f.code,f.msg);
        }
      }
      G.inv.fails=r.fails.slice();
      const el=document.getElementById('inv');
      if(el)el.textContent=G.inv.fails.length;
      const box=document.getElementById('invfail');
      if(box){
        if(G.inv.fails.length){
          const f=G.inv.fails[0];
          box.textContent='断言失败 '+G.inv.fails.length+' · '+tag+' · '+f.code+' · '+f.msg;
          box.classList.remove('hide');
        }else box.classList.add('hide');
      }
      if(STRICT&&G.inv.fails.length){
        const f=G.inv.fails[0];
        throw new Error('SKInvariants['+tag+'] '+f.code+' '+f.msg);
      }
      return r;
    }

    /* DEV 横栏：一人一张小卡（名字 / 身份 / 状态 / 舱室 + 身上的资源）。
       资源是玩家在正常对局里看不到的信息，所以只在这里展示，不进 HUD。
       卡片横向排开贴顶，#hud 由 syncDevUi 下移让位，绝不压住左上角。

       性能（2026-11-13）：以前每 30 帧重建一次 innerHTML。高刷屏 30 帧只有 ~0.18s，
       15 张卡反复重建会周期性顶掉一帧；现在卡片只建一次，之后原地改文本，
       并按墙钟 500ms 刷新（与原注释的 0.5s 口径一致），内容没变就不写 DOM。 */
    let devCards=[];
    function renderDevPanel(){
      const box=document.getElementById('dev-rows');
      if(!box||!G)return;
      if(devCards.length!==G.agents.length||devCards.some((r,i)=>r.a!==G.agents[i])){
        box.textContent='';devCards=[];
        for(const a of G.agents){
          const root=document.createElement('div');
          const top=document.createElement('div');top.className='top';
          const b=document.createElement('b'),sp=document.createElement('span');
          top.append(b,sp);
          const i=document.createElement('i'),u=document.createElement('u');
          root.append(top,i,u);
          box.append(root);
          devCards.push({a,root,b,sp,i,u,line:'',res:'',cls:''});
        }
      }
      for(const a of G.agents){
        const r=devCards[a.i];
        if(!r)continue;
        let st='待机';
        if(!a.alive) st=a.ghost?'幽灵':'出局';
        else if(a.downed) st='濒死';
        else if(a.detained) st='被擒';
        else if(a.doing>0) st=(a._doing==='task'?'做任务':(a._doing==='fix'?'修故障':
          (a._doing==='revive'?'施救':(a._doing==='qual'?'领申请单':(a._doing==='ammo'?'取子弹':
          (a._doing==='med'?'取医疗包':(a._doing==='breaker'?'拉闸':(a._doing==='fake'?'假装做任务':'行动'))))))));
        else if(a.moving) st='移动';
        const bp=bodyPos(a);
        const where=bp?roomNameAt(bp[0],bp[1]):roomNameAt(a.x,a.y);
        const name=a.name+(a===G.me?(G.spectMode?'（AI）':'（你）'):'');
        /* 卡片会被压到 1/8 屏宽，资源行必须紧凑：空格与「·」在这里是纯浪费 */
        const res='弹'+a.bullet+' 包'+a.medkit+' 单'+a.qual
          +(a.qualPending>0?'+'+a.qualPending:'')
          +' 任务'+a.tIdx+'/'+a.tasks.length+(a.alien?' 刀'+a.knife:'');
        const line=st+' · '+where+(a.detained?' · 被锁':(a.draggedBy!=null?' · 被拖':(a.drag!=null?' · 拖尸':'')));
        const cls='dr'+(a.alien?' al':'')+((a===G.me&&!G.spectMode)?' me':'')+(!a.alive?' dead':'');
        if(r.b.textContent!==name)r.b.textContent=name;
        const role=a.alien?'内鬼':'人类';
        if(r.sp.textContent!==role)r.sp.textContent=role;
        if(r.line!==line){r.line=line;r.i.textContent=line;}
        if(r.res!==res){r.res=res;r.u.textContent=res;}
        if(r.cls!==cls){r.cls=cls;r.root.className=cls;}
      }
    }
    function syncDevUi(){
      if(SIM_RUN)return;
      const on=!!(G&&(G.dev||G.spectMode));
      const dev=document.getElementById('dev');
      if(dev)dev.classList.toggle('hide',!on);
      const dl=document.getElementById('devline');
      if(dl){
        dl.classList.toggle('hide',!on);
        dl.innerHTML=G&&G.spectMode?'旁观者 · <b>全知总览</b> · 断言 <b id="inv">0</b> 失败'
          :'DEV <b>无敌 · 全知</b> · 断言 <b id="inv">0</b> 失败';
      }
      const dt=dev&&dev.querySelector('.dt span');
      if(dt)dt.textContent=G&&G.spectMode?'旁观者 · 全知总览（不参与对局）':'DEV · 全知总览';
      if(on)renderDevPanel();
      /* 横栏贴顶：先渲染再量高度，把 #hud 整体让下去，
         左上角的维修进度 / 存活人数 / 个人任务永远不被遮住 */
      const hud=document.getElementById('hud');
      /* 横栏高度要等布局落定才量得准（首次显示时 offsetHeight 还是 0）：
         同步一次 + 下一帧再校正一次，保证左上角的维修进度永远在横栏下方。 */
      const place=()=>{
        /* 横栏高度按运行时实测，窄屏会从 8 列变 5/3 列，别写死 134。 */
        const off=on&&dev?dev.offsetHeight:0;
        if(hud)hud.style.top=on?Math.max(96,off+18)+'px':'';
        /* T3（2026-11-05）：DEV / 旁观顶栏贴顶时，会议卡与结算卡改为"从栏底开始"。
           不用 margin-top —— 覆盖层是 flex 居中，margin 会被折半，窄屏仍可能被盖。
           改成 padding-top + align-items:flex-start，位移等于实测栏高。 */
        const meet=document.getElementById('meet');
        if(meet){
          meet.style.paddingTop=off?off+'px':'';
          meet.style.alignItems=off?'flex-start':'';
        }
        const mtg=document.querySelector('#meet .mtg');
        if(mtg)mtg.style.maxHeight=off?('calc(100vh - '+(off+16)+'px)'):'';
        const end=document.getElementById('end');
        if(end){
          end.style.paddingTop=off?off+'px':'';
          end.style.alignItems=off?'flex-start':'';
        }
        const endCard=document.querySelector('#end .card');
        if(endCard)endCard.style.maxHeight=off?('calc(100vh - '+(off+16)+'px)'):'';
      };
      place();
      if(on&&typeof requestAnimationFrame==='function')requestAnimationFrame(place);
      /* 濒死人数是对局隐藏信息：只有 DEV / 旁观全知才显示 */
      const dnw=document.getElementById('dnwrap');
      if(dnw)dnw.classList.toggle('hide',!on);
    }
    function toggleDev(){
      if(!G)return;
      G.dev=!G.dev;
      syncDevUi();
      toast(G.dev?'DEV：无敌 + 全知（F2 关闭）':'DEV：已关闭');
    }
    /* 三态灯：0 常态（引擎/配电暗）· 1 电路修好（全亮）· 2 拉闸（只有会议室亮）。
       电路维修一旦完成，引擎与配电室就**永久**并入亮房（2026-11-20 用户裁定），
       不再是"修好后只亮这一夜、过夜又暗回去"；powerFixed 只在配电室再次被破坏时复位。 */
    function refreshLight(){
      const st=G.lightState|0;
      if(!G.litBase)G.litBase={};
      /* litBase = 电网供给真值；G.lit = 叠加「舱室断电」遮罩后的实际照明（所有读取点不动） */
      for(const r of M.rooms){
        if(st===2) G.litBase[r.id]=(r.id==='bridge');
        else if(st===1) G.litBase[r.id]=true;
        else G.litBase[r.id]=(r.light==='bright')||
          (!!G.powerFixed&&(r.id==='engine'||r.id==='power'));
      }
      applyRoomOut();
      /* 走廊灯：常态亮，拉闸后全熄（含桥接灯带） */
      G.corrLit=(st!==2);
      G.blackout=(st===2);
    }
    /* 舱室断电遮罩（2026-11-21 用户裁定「破坏加强」）：
       破坏成功 → roomOut[rid]=15 秒固定；该舱变暗 + 门禁 2 秒扫描（doorTick 复用）；
       修好该舱故障 → 立即清零。 */
    function applyRoomOut(){
      if(!G.lit)G.lit={};
      for(const r of M.rooms){
        const out=!!(G.roomOut&&G.roomOut[r.id]>0);
        G.lit[r.id]=!!(G.litBase&&G.litBase[r.id])&&!out;
      }
    }
    /* 2026-11-21/22：破坏导致的断电期间，该舱室的普通任务暂停；
       修故障（fix）允许在断电期间进行，修好后提前恢复供电（见 finishFix）。 */
    function outBlocksDoing(a){
      if(!a||!G||!G.roomOut)return false;
      if(a._doing!=='task')return false;
      const rid=(a._taskPt!=null&&M.points[a._taskPt])?M.points[a._taskPt].room:null;
      return !!(rid&&G.roomOut[rid]>0);
    }
    function roomOutTick(dt){
      if(!G.roomOut)return;
      let ch=false;
      for(const k in G.roomOut){
        G.roomOut[k]-=dt;
        if(G.roomOut[k]<=0){delete G.roomOut[k];ch=true;}
      }
      if(ch)applyRoomOut();
    }
    /* 合闸（恢复供电）：未修电路 4.5 秒；修好电路（powerFixed）3 秒。 */
    function breakerOnTime(){ return G.powerFixed?3:4.5; }
    /* 拉闸（造成断电）：本夜第 1/2/3 次 = 3/6/9 秒，第 4 次起恒 9 秒。
       计数只在**真正断电那一刻** +1（见 pullBreaker），站桩中途被打断不消耗名额；
       G.breakerPulls 每夜重置，所以第 2 夜重新从 3 秒起算。 */
    function breakerOffTime(){
      const n=Math.max(0,(G.breakerPulls||0))+1;
      return Math.min(9,3*n);
    }
    /* 所有入口（玩家轮盘、AI 合闸/拉闸、UI 提示）都只读这一个函数 */
    function breakerPullTime(){
      return G.lightState===2?breakerOnTime():breakerOffTime();
    }
    /* 电闸拉杆角度：按供电状态平滑过渡（模块级变量，只在渲染里用） */
    let BREAKER_LEVER=0;
    function breakerPuller(){
      for(const a of G.agents){
        if(a._doing==='breaker'&&a.doing>0&&a._dur>0)
          return {p:1-a.doing/a._dur, heavy:a._dur>4};
      }
      return null;
    }
    function pullBreaker(actor){
      const wasOff=G.lightState===2;
      G.lightState=(wasOff?(G.powerFixed?1:0):2);
      /* 本夜拉闸次数只在这里累加：真正把灯拉黑的那一次才消耗名额 */
      if(!wasOff&&G.lightState===2)G.breakerPulls=(G.breakerPulls||0)+1;
      refreshLight(); SND.breaker(); pulseHud('pwr');
      /* 断电期间每扇门单独扫描 2 秒（人离开重新上锁）；恢复供电立即清零 */
      for(const d of (G.doors||[]))d.scanT=0;
      const br=M.facility.find(f=>f.kind==='breaker');
      logEvent('breaker',{actor:actor?actor.i:null,on:G.lightState!==2,state:G.lightState,
        room:br?roomIdAt(br.x,br.y):'power',x:br?+br.x.toFixed(1):null,y:br?+br.y.toFixed(1):null});
      if(br){
        G.fx.push({type:'power',x:br.x,y:br.y,t:1.0,dur:1.0,on:G.lightState!==2});
        /* 断电是重动作：拉杆落下时补一圈电弧，6 秒重闸（配电已修复）电火花更密 */
        G.fx.push({type:'spark',x:br.x,y:br.y,t:1.0,dur:1.0});
        if(G.lightState===2&&G.powerFixed)
          G.fx.push({type:'alarm',x:br.x,y:br.y,t:1.4,dur:1.4});
        hear(br.x,br.y,'power',1.1);
        /* 正向信任：把闸合上 = 当着人的面做好事。
           异形的"合闸伪装"就靠这一条兑现成 cred（见 alienSupport 的 breakerOn）。 */
        if(G.lightState!==2)credBroadcast(actor,'breakerOn',br.x,br.y);
        noticeAction(actor,br.x,br.y,6,'breaker');
        aiHear('power',br.x,br.y,30,{actor:actor});
        envNotice('lights',br.x,br.y,G.lightState===2?0.85:0.45);
      }
      toast(G.lightState===2
        ?'电闸已拉下：全船变暗 · 走廊灯全熄 · 监控信号中断 · 所有门需扫描 2 秒才能通过'
          +' · 本夜第 '+G.breakerPulls+' 次，再拉要 '+breakerOffTime()+' 秒'
        :('电闸已合上：'+(G.powerFixed?'配电已修复':'')+'全船照明恢复 · 自动门安检解除'
          +' · 合闸耗时 '+breakerOnTime()+' 秒'));
    }
    /* 单机暂停：冻结 update 与 SKClock（恢复时整体平移相位时间）。
       会议里按人分两档（2026-11-15 修「变成幽灵后按 ESC 没反应」）：活人有发言/投票/跳过，
       会议期间不暂停（原口径）；幽灵与旁观者没有任何可操作项（canSkip=canAct||spectMode），
       ESC 是他们唯一的出口 → 放行，并冻结会议时钟与发言排期（G.pauseMeet；夹具大量用
       `g.paused=true` 当"冻结世界但仍要台词推进"的开关，所以不能直接读 paused）。 */
    function togglePause(){
      if(!G||G.over||G.inspect||G.camView||G.pipePick||G.sabPick)return;
      if(G.meet&&G.me&&G.me.alive&&!G.me.downed&&!G.spectMode)return;
      const el=document.getElementById('pause');
      if(!G.paused){
        G.paused=true; G.pauseAt=performance.now(); G.pauseT=performance.now()/1000;
        G.pauseMeet=!!G.meet;
        const info=document.getElementById('p-info');
        if(info)info.textContent=G.designMode
          ?'设计者纯净模式 · 世界已冻结 · 26 个任务点全开放'
          :('第 '+G.night+' 夜 · 剩余 '+Math.max(0,Math.round(G.t))+' 秒 · 任务 '+G.me.tIdx+'/4');
        if(el)el.classList.remove('hide');
      }else{
        const d=performance.now()-(G.pauseAt||performance.now());
        if(G.phase){G.phase.startedAt+=d;G.phase.endsAt+=d;}
        G.paused=false; G.pauseMeet=false;
        if(el)el.classList.add('hide');
      }
    }
    function restartGame(){
      G.paused=false; G.pauseMeet=false;
      const el=document.getElementById('pause'); if(el)el.classList.add('hide');
      newGame();
    }
    function exitToMenu(){ stop(); }
    
    /* ---------------- 胜负 ---------------- */
    /* 人类维修胜利目标分的唯一真源：checkWin、结算文案、HUD 上限与进度条
       全部读这里。之前 HUD 单独写死「/ 40」，与 45 分的实际口径不符。
       2026-11-03：数值搬到 SKSanity.WIN（**没改数**），报告侧要能读配置快照。 */
    const WIN_PTS=SKSanity.WIN.pts;

    /* ---------------- 移动 ---------------- */
    /* 场上所有活人（玩家 / AI 人类 / AI 异形）共用同一移动速度；
       拖拽尸体与幽灵态是明确的例外，速度单独写在调用处。
       异形刚放倒人后的**逃逸加速**读 `a.rushT`（SKSanity.RUSH，独立计时器，与红身无关）。
       次序固定为 **拖尸 > 加速 > 基础**：拖着尸体还提速 50% 会直接毁掉藏尸的紧张感，
       也违背"AI 不许拖着尸体满速跑"那条教训。 */
    const MOVE_SPEED=SKT2Space.MOVE_SPEED;
    /* 拖拽统一降速到 2.5 格/秒；AI 与玩家共用同一入口，避免出现"AI 拖着尸体跑得比人快" */
    const DRAG_SPEED=SKT2Space.DRAG_SPEED;
    function moveSpeed(a){
      if(a&&a.drag!=null)return DRAG_SPEED;
      let sp=MOVE_SPEED;
      if(a&&a.rushT>0){
        const R=SKSanity.RUSH, frac=R.decay?Math.max(0,Math.min(1,a.rushT/Math.max(0.01,R.dur||1))):1;
        sp*=(1+(R.mul-1)*frac);
      }
      if(G&&G.terminator&&a&&a.alien)sp*=1.5;
      return sp;
    }
    /* 击杀加速的唯一授予入口：只由"把人放倒"的结算调用（knife / fireShot）。
       绑放倒而不绑致死 —— 这游戏里刀枪都只把人打成濒死，真死常在天亮失血/驱逐，
       绑致死等于没有这个机制。绝不从 redT 推导：红身是目击证据与表现，
       rushT 是体力状态，两者时长相等只是巧合。 */
    function killRushStart(a){
      const R=SKSanity.RUSH;
      if(!a||!a.alive)return;
      if(R.alienOnly&&!a.alien)return;
      a.rushT=R.dur;
      if(G.simMode&&G.simStats)G.simStats.rushKills=(G.simStats.rushKills||0)+1;
    }
    function walkTo(a,x,y){
      a._stuckT=0;
      if(G&&G.terminator&&!freeFly(a)){
        const tr=roomAt(x,y), cr=roomAt(a.x,a.y);
        if(tr&&tr.id!=='bridge'&&cr!==tr){
          const fb=cr||M.rooms.find(q=>q.id==='bridge')||M.rooms[0];
          const sp=SKT2Space.idleSpot(fb); x=sp[0]; y=sp[1];
        }
      }
      /* 不可达目标不要每帧重跑 A*：仅对同一失败终点冷却；AI 改变索敌/换目标时立即清冷却重算 */
      if(a!==G.me||G.spectMode){
        if((a._pathCD||0)>0){
          if(a._failX!=null&&Math.hypot(x-a._failX,y-a._failY)<0.8)return;
          a._pathCD=0;
        }
      }
      const p=astar(a.x,a.y,x,y);
      if(!p&&(a!==G.me||G.spectMode)){a._pathCD=1.2;a._failX=x;a._failY=y;}
      if(p){
        a._failX=null;a._failY=null;
        if(a.moving&&p.length>1&&pathClear(a.x,a.y,p[1][0],p[1][1]))p.shift();
        a.path=p;
      }
    }
    /* 旁观者相机：不在对局里，直线穿墙、9 格/秒，不参与任何碰撞与判定 */
    const SPECT_SPEED=SKT2Space.SPECT_SPEED;
    function stepSpect(dt){
      const sp=G&&G.spect; if(!sp)return;
      if(!sp.path||!sp.path.length){sp.moving=false;return;}
      sp.moving=true;
      let left=SPECT_SPEED*dt;
      while(left>0&&sp.path.length){
        const p=sp.path[0],dx=p[0]-sp.x,dy=p[1]-sp.y,d=Math.hypot(dx,dy);
        if(d<0.05){sp.path.shift();continue;}
        if(Math.abs(dx)>Math.abs(dy))sp.dir=dx>0?'right':'left';else sp.dir=dy>0?'down':'up';
        if(d<=left){sp.x=p[0];sp.y=p[1];left-=d;sp.path.shift();}
        else{sp.x+=dx/d*left;sp.y+=dy/d*left;left=0;}
      }
      sp.moving=!!(sp.path&&sp.path.length);
    }
    function camFocus(){ return (G&&G.spectMode&&G.spect)?G.spect:G.me; }
    /* 穿墙口径的唯一收口：真正的幽灵（死者）与设计者模式。
       门阻挡、围墙兜底、拐角重寻路三处都读它，不要在各分支里各写一遍条件。 */
    function freeFly(a){ return !!(G&&G.designMode)||(a.ghost&&!a.alive); }
    function stepMove(a,dt,sp){
      /* stunT：无人机救起后的 3 秒僵直，与保安拘留同样只挡移动 */
      if(a.detained||(a.stunT||0)>0){a.moving=false;return true;}
      if(!a.path||!a.path.length){a.moving=false;a._vx=0;a._vy=0;return true;}
      a.moving=true;
      const ox=a.x, oy=a.y;
      a._vx=0; a._vy=0;
      let left=sp*dt;
      while(left>0&&a.path.length){
        const p=a.path[0],dx=p[0]-a.x,dy=p[1]-a.y,d=Math.hypot(dx,dy);
        if(d<0.02){a.path.shift();continue;}
        if(Math.abs(dx)>Math.abs(dy)) a.dir=dx>0?'right':'left'; else a.dir=dy>0?'down':'up';
        if(d<=left){
          if(!freeFly(a)&&doorBlockedSegment(a.x,a.y,p[0],p[1])){
            a.moving=false;a._doorWaitT=(a._doorWaitT||0)+dt;
            if(a._doorWaitT>DOOR_SCAN_TIME+0.8){a._doorWaitT=0;a.path=null;a._pathCD=0.5;}
            return false;
          }
          a._doorWaitT=0;a.x=p[0];a.y=p[1];left-=d;a.path.shift();
        }
        else{
          const nx=a.x+dx/d*left, ny=a.y+dy/d*left;
          if(!freeFly(a)&&doorBlockedSegment(a.x,a.y,nx,ny)){
            a.moving=false;a._doorWaitT=(a._doorWaitT||0)+dt;
            if(a._doorWaitT>DOOR_SCAN_TIME+0.8){a._doorWaitT=0;a.path=null;a._pathCD=0.5;}
            return false;
          }
          a._doorWaitT=0;a.x=nx;a.y=ny;left=0;
        }
      }
      /* 围墙兜底：活人永远留在船体可行走面内；幽灵与设计者才允许穿墙 */
      if(!freeFly(a)&&!free(a.x,a.y)){
        const f=nearestFree(a.x,a.y); a.x=f[0]; a.y=f[1];
      }
      /* 拐角卡死兜底：路径还在但连续 0.7 秒没有位移 ⇒ 从最近可走点重寻路 */
      if(!freeFly(a)&&a.path&&a.path.length){
        if(Math.hypot(a.x-ox,a.y-oy)<0.004)a._stuckT=(a._stuckT||0)+dt;
        else a._stuckT=0;
        if(a._stuckT>0.7){
          const dest=a.path[a.path.length-1];
          const f=nearestFree(a.x,a.y);
          a.x=f[0];a.y=f[1];
          a._stuckT=0;
          a.path=astar(a.x,a.y,dest[0],dest[1]);
        }
      }else a._stuckT=0;
      /* 脚步：按实际走过的距离触发，近处才响。
         幽灵（a.alive=false）不发出任何脚步痕迹：它们飘在墙里，既不该响，
         也不该在声纹上留下一个"有人在走"的圈——那会让活人误读现场。 */
      const moved=sp*dt;
      a._stepAcc=(a._stepAcc||0)+moved;
      if(a._stepAcc>=0.78){
        a._stepAcc=0;
        if(a.alive){
          const dme=Math.hypot(a.x-G.me.x,a.y-G.me.y);
          if(dme<8&&(a===G.me||visibleAt(a.x,a.y))) SND.step(a===G.me?0.42:SND.volAt(a.x,a.y,0.6));
          /* 声纹：别人的脚步即使被墙挡住也能听见方向（近处才画） */
          if(a!==G.me&&dme<14) hear(a.x,a.y,'step',Math.max(0.18,0.7*(1-dme/14)));
        }
      }
      a.moving=!!(a.path&&a.path.length);
      /* 记住最后一次真实位移方向，供 agentAimAng 在她停下后继续当"手电朝向" */
      if(Math.hypot(a.x-ox,a.y-oy)>0.002)a._aimAng=Math.atan2(a.y-oy,a.x-ox);
      if(a.doing>0&&Math.hypot(a.x-ox,a.y-oy)>0.002)a._moveHit=true;
      if(a.drag!=null)syncDragOf(a);
      a._vx=a.x-ox;a._vy=a.y-oy;
      return !a.moving;
    }
    
    /* ---------------- 交互 ---------------- */
    function nearPipe(a){
      let best=null,bd=1.6;
      for(const q of M.pipes){ const d=Math.hypot(q.x-a.x,q.y-a.y); if(d<bd){bd=d;best=q;} }
      return best;
    }
    function pipeOpts(from){ return M.pipes.map((q,i)=>({q,i})).filter(o=>o.q!==from); }
    function openPipePick(from){
      if(!G||G.meet||G.over||G.inspect||G.camView||G.sabPick)return false;
      const me=G.me;
      if(!me.alive||me.downed||me.detained)return false;
      if(!me.alien&&!G.designMode){toast('管道口：你没有能力打开它');return false;}
      if(!from)from=nearPipe(me);
      if(!from){toast('要站在管道口才能钻地道');return false;}
      /* 2026-11-03 用户裁定"AI 与玩家数值完全一致"：钻管道的冷却两边同一个数。
         以前 AI 是 20 秒冷却、玩家**零冷却**（可以连着钻），那是玩家白拿的特权。
         设计者模式是验地图的工具，冷却只会挡住"连着钻八个口"，跳过。 */
      if(!G.designMode&&(me._pipeCD||0)>0){
        toast('管道还没冷却完（还要 '+Math.ceil(me._pipeCD)+' 秒）');return false;}
      G.pipePick={from:M.pipes.indexOf(from)};
      me.path=null;me.doing=0;me._doing=null;
      const opts=pipeOpts(from), box=document.getElementById('pipe-list');
      box.innerHTML=opts.map((o,n)=>{
        const nm=roomNameById(o.q.room),d=Math.hypot(o.q.x-me.x,o.q.y-me.y);
        return '<button data-pipe="'+o.i+'"><span class="pn">'+(n+1)+'</span>'
          +'<span class="pr">'+nm+'</span><span class="pd">'+d.toFixed(0)+' 格</span></button>';
      }).join('');
      [...box.children].forEach(btn=>{btn.onclick=()=>pickPipe(+btn.dataset.pipe);});
      document.getElementById('pipe-sub').textContent=
        '当前：'+roomNameById(from.room)+' 管道口 · 数字键 1–'+opts.length+' 直接选择';
      document.getElementById('pipe').classList.remove('hide');
      SND.interact(); hear(from.x,from.y,'pipe',0.8);
      return true;
    }
    function closePipePick(silent){
      if(G)G.pipePick=null;
      const el=document.getElementById('pipe'); if(el)el.classList.add('hide');
      if(!silent)toast('已取消');
    }
    function pickPipe(i){
      const pp=G&&G.pipePick; if(!pp)return false;
      if(i===pp.from)return false;
      const to=M.pipes[i]; if(!to)return false;
      const from=M.pipes[pp.from];
      const me=G.me;
      if(!me.alien&&!G.designMode)return false;
      if(me.drag!=null)releaseDragBy(me,true);
      me.x=to.x;me.y=to.y;me.path=null;me.moving=false;me._stepAcc=0;
      /* 冷却在**真的钻过去之后**才计（打开选择框又取消不该罚）；与 AI 同一个 PIPE.cooldown */
      me._pipeCD=SKSanity.PIPE.cooldown;
      G.pipePick=null;
      document.getElementById('pipe').classList.add('hide');
      G.fx.push({type:'pipefx',x:to.x,y:to.y,t:0.8,dur:0.8});
      SND.pipe(); hear(to.x,to.y,'pipe',1.1);
      logEvent('pipe',{actor:me.i,from:from?from.room:null,to:to.room,
        x:+to.x.toFixed(1),y:+to.y.toFixed(1)});
      if(from)witnessAlienAction(me,from.x,from.y,6,'pipe');
      witnessAlienAction(me,to.x,to.y,6,'pipe');
      aiHear('pipe',to.x,to.y,12,{actor:me});
      toast('穿管道 → '+roomNameById(to.room));
      return true;
    }
    function camMonitor(){ return M.facility.find(f=>f.kind==='monitor'); }
    /* 物资申请单：中央会议室圆桌领取；军械库/医疗间各有专用补给点 */
    function roundTableCover(){
      return M.cover.find(c=>c.room==='bridge'&&c.label==='圆桌')||null;
    }
    function roundTableClaimSpot(){
      const t=roundTableCover(); if(!t)return null;
      const cx=t.x+t.w/2, cy=t.y+t.h+1.2;
      /* 2026-11-06 掩体重构：圆桌下方 1.2 格现在被一圈议席占住，
         领申请单的点必须落在**真的能站人**的位置，否则 AI 永远领不到。
         先试原口径，再沿圆桌外圈找最近的空格。 */
      if(free(cx,cy))return {x:cx,y:cy,label:'圆桌 · 物资申请单'};
      for(let r=1.2;r<=3.0;r+=0.2){
        for(let i=0;i<24;i++){
          const a=i/24*Math.PI*2;
          const x=t.x+t.w/2+Math.cos(a)*r, y=t.y+t.h/2+Math.sin(a)*r;
          if(free(x,y))return {x:+x.toFixed(2),y:+y.toFixed(2),label:'圆桌 · 物资申请单'};
        }
      }
      return {x:cx,y:cy,label:'圆桌 · 物资申请单'};
    }
    function nearRoundTable(a){
      const t=roundTableCover(); if(!t)return null;
      const dx=Math.max(t.x-a.x,0,a.x-(t.x+t.w));
      const dy=Math.max(t.y-a.y,0,a.y-(t.y+t.h));
      return Math.hypot(dx,dy)<2.3?t:null;
    }
    function supplyPoints(){ return M.facility.filter(f=>f.kind==='supply'); }
    function nearSupply(a){
      let best=null,bd=1.7;
      for(const q of supplyPoints()){
        const d=Math.hypot(q.x-a.x,q.y-a.y);
        if(d<bd){bd=d;best=q;}
      }
      return best;
    }
    function supplyCoolLeft(item){
      return Math.max(0,(G&&G.supplyCD&&G.supplyCD[item])||0);
    }
    function supplyCDTick(dt){
      if(!G||!G.supplyCD)return;
      if(G.supplyCD.ammo>0)G.supplyCD.ammo=Math.max(0,G.supplyCD.ammo-dt);
      if(G.supplyCD.med>0)G.supplyCD.med=Math.max(0,G.supplyCD.med-dt);
    }
    function supplyTargetFor(a){
      if(!a||!a.qual||a.qual<1)return null;
      /* 有人濒死时医疗包优先；否则只要没有子弹就用申请单备弹。
         不再要求“当前已有嫌疑人”——AI 会先武装自己，再去找人。
         2026-11-22：补给箱有 20 秒冷却，冷却中跳过对应补给点。 */
      if(a.medkit<1&&supplyCoolLeft('med')<=0&&G.agents.some(v=>v!==a&&v.alive&&v.downed))return 'med';
      if(a.bullet<1&&supplyCoolLeft('ammo')<=0)return 'ammo';
      return null;
    }
    function qualDesk(){ return roundTableClaimSpot(); }
    function nearMonitor(a){
      const m=camMonitor();
      return (m&&Math.hypot(m.x-a.x,m.y-a.y)<1.8)?m:null;
    }
    function inCamRoom(a){const r=roomAt(a.x,a.y);return !!(r&&r.id==='cam');}
    function openCams(){
      if(!G||G.over||G.meet||G.inspect||G.pipePick||G.sabPick)return false;
      const me=G.me;
      if(!me.alive||me.downed||me.detained)return false;
      if(!inCamRoom(me)&&!nearMonitor(me)){toast('要走到监控室才能调取画面');return false;}
      me.path=null;me.doing=0;me._doing=null;
      G.camView=true;
      document.getElementById('cam').classList.remove('hide');
      const st=document.getElementById('cam-state');
      if(st){st.textContent=G.lightState===2?'● 信号中断 · 电闸断开':'● '+M.rooms.length+' 路在线';st.classList.toggle('cut',G.lightState===2);}
      const meta=document.getElementById('cam-meta');
      if(meta)meta.textContent='第 '+G.night+' 夜 · 剩余 '+Math.max(0,G.t).toFixed(0)+'s';
      SND.interact();
      toast(G.lightState===2?'监控信号中断：先合上配电室的电闸':'监控台已接入 · V / ESC 退出');
      return true;
    }
    function closeCams(silent){
      if(G)G.camView=false;
      const el=document.getElementById('cam');if(el)el.classList.add('hide');
      if(!silent)toast('已离开监控台');
    }
    function hear(x,y,kind,str){
      /* A 批（2026-11-05）：**听觉不受 UI 遮罩影响** —— 只有 suspend 才断。
         以前这里写死 `G.camView` 直接 return，等于"看监控就聋了"，与三态口径冲突。 */
      if(!G||attention(G.me)==='suspend')return;
      if(!G.me||!G.me.alive)return;
      const alienOnly=(kind==='knife'||kind==='pipe'||kind==='sabotage'||kind==='bot');
      const mul=(alienOnly&&SKSanity.SOUND&&SKSanity.SOUND.alienActMul)?SKSanity.SOUND.alienActMul:1;
      const maxR=18*mul;
      const d=Math.hypot(x-G.me.x,y-G.me.y);
      if(d>maxR)return;
      if(G.waves.length>52)G.waves.shift();
      G.waves.push({x,y,kind:kind||'step',t:0,dur:0.9+Math.min(0.5,d*0.02),
        str:Math.max(0.22,1-d/maxR)*(str==null?1:str)});
      /* N5（2026-11-05）：声纹环第一次出现时教一次，之后不再打扰。 */
      if(!G.waveHint){
        G.waveHint=true;
        toast('声纹环：声音的方位 · 越近越亮 · 不显示身份');
      }
    }
    function nearPoint(a){
      let best=null,bd=2.6;
      for(const p of M.points){
        const d=Math.hypot(p.x-a.x,p.y-a.y);
        if(d<bd){bd=d;best=p;}
      }
      return best;
    }
    /* 玩家音频的可听门限：与 AI 听觉读同一个半径（SKSanity.SOUND），
       超过半径直接不播 —— SND.volAt 只做距离衰减，保底 0.14 会让全图都听得见，
       那是"远处有底音"，不是"远处也能听见惨叫"（2026-11-20 用户裁定）。 */
    function playerAudibleAt(x,y,r,alienOnly){
      if(!G||!G.me)return false;
      const mul=(alienOnly&&SKSanity.SOUND&&SKSanity.SOUND.alienActMul)?SKSanity.SOUND.alienActMul:1;
      return Math.hypot(x-G.me.x,y-G.me.y)<=r*mul;
    }
    /* 剩余任务列表的读取分散在 taskPlan / HUD / 幽灵分支里，直接用 a.tasks 与 a.tIdx；
       早前的 myTasksLeft() 包装没有任何调用点，已删。 */

    /* ---------------- 异形破坏 / 故障维修 ----------------
       每个异形每晚一次破坏技：选一个非会议室舱室，抵达后损毁该舱室的设备。
       故障 30 秒内没人连续修满 10 秒就扣 5 点维修进度；天亮前没修完不追罚。
       幽灵不能破坏（但可以参与维修），破坏必须在活着的异形手里。 */
    /* 破坏技能（2026-11-01 探查结论）：使用率 30% / 命中率 9.6% 只是表象，
       根因是 AI 调度耦合（td>5 门槛 / 与拉闸共名额 / 随机选房跨图）与
       envNotice 全船广播（破坏 = 免费全船警铃）。数值暂不动，等讨论定方案。 */
    /* 破坏/维修的窗口、站桩秒数与近身判定距离（2026-11-03 外提到 SKSanity，**数值照旧**）：
       报告侧要读配置快照，散在 game.js 里的数读不到。 */
    const SAB_TIME=SKSanity.STAND.fault, FIX_TIME=SKSanity.STAND.fix,
          SAB_RANGE=SKSanity.REACH.sabotage, FIX_RANGE=SKSanity.REACH.fix;
    /* 专用补给点兑换物资的站桩时长（2026-10-31：子弹 10 → 7 秒、医疗包 6 → 5 秒）。
       玩家与 AI 共用这两个常量，改这里即可，别在调用处再写死数字。 */
    const SUPPLY_AMMO_TIME=SKSanity.STAND.ammo, SUPPLY_MED_TIME=SKSanity.STAND.med,
      SUPPLY_QUAL_TIME=SKSanity.STAND.qual;
    /* 电闸交互半径（2026-10-31）：锚点对齐到柜体中心后，柜体是 1.6×2.2 格的大件，
       1.6 格时代玩家贴着正面都按不到。三处判定（玩家轮盘 / AI 合闸 / AI 拉闸）共用。 */
    const BREAKER_USE_R=2.0;
    function dmgOfRoom(rid){ return G.dmg.find(d=>d.room===rid)||null; }
    function sabRoomOk(rid){
      if(G&&G.terminator)return false;
      return !!rid&&rid!=='bridge'&&M.rooms.some(r=>r.id===rid)&&!dmgOfRoom(rid);
    }
    /* 破坏落点：在该舱室的**任务点**里随机抽一个设备（硬点权重更高），
       不再固定取第一个硬点、更不落舱室中心（2026-11-01 用户要求）。
       这样"被损毁的东西"有名字、有具体位置，维修的人本来就会往那儿去；
       异形也必须真的走到那台设备前下手，而不是踏进舱门就引爆整间房。 */
    /* 落点缓存：同一夜同一舱室必须返回同一个设备。
       否则 pickSabRoom 抽一次、damageRoom 又抽一次，会出现"报的是手术台、
       坏的是药柜"，AI 侧的 _sabSpot 也会来回改目标。每夜在 startNight 清空。 */
    const SAB_SPOT_CACHE={};
    function sabSpot(rid){
      if(SAB_SPOT_CACHE[rid])return SAB_SPOT_CACHE[rid];
      const ps=M.points.filter(p=>p.room===rid);
      if(ps.length){
        /* **均匀随机**取该舱室的任意任务点（2026-11-01 用户裁定）。
           之前给硬点 0.6 权重，结果老是抽到那几个靠近房间中心的硬点，
           看起来就像"破坏点还在中心"。均匀抽才是"任意维修点"。 */
        const p=ps[Math.floor(Math.random()*ps.length)];
        const f=nearestFree(p.x,p.y);
        return (SAB_SPOT_CACHE[rid]={room:rid,x:f[0],y:f[1],label:p.label});
      }
      const r=M.rooms.find(q=>q.id===rid);
      if(!r)return null;
      const f=nearestFree(r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2);
      return (SAB_SPOT_CACHE[rid]={room:rid,x:f[0],y:f[1],label:r.name+'设备'});
    }
    function nearDmg(a,maxD){
      let best=null,bd=maxD==null?FIX_RANGE:maxD;
      for(const d of G.dmg){
        const dd=Math.hypot(d.x-a.x,d.y-a.y);
        if(dd<bd){bd=dd;best=d;}
      }
      return best;
    }
    function openSabPick(){
      if(!G||G.over||G.meet||G.inspect||G.camView||G.pipePick)return false;
      const me=G.me;
      if(!me.alive||me.downed||me.detained){toast('当前状态无法破坏');return false;}
      if(!me.alien&&!G.designMode){toast('你做不到');return false;}
      if(me.sabUsed&&!G.designMode){toast('今晚已经破坏过了');return false;}
      const rooms=M.rooms.filter(r=>sabRoomOk(r.id));
      if(!rooms.length){toast('已经没有可破坏的舱室');return false;}
      G.sabPick={rooms:rooms.map(r=>r.id)};
      me.path=null;me.moving=false;me.doing=0;me._doing=null;
      const box=document.getElementById('sabot-list');
      box.innerHTML=rooms.map((r,n)=>{
        const sp=sabSpot(r.id),d=sp?Math.hypot(sp.x-me.x,sp.y-me.y):0;
        return '<button data-room="'+r.id+'"><span class="pn">'+(n+1)+'</span>'
          +'<span class="pr">'+r.name+'</span><span class="pd">'+d.toFixed(0)+' 格</span></button>';
      }).join('');
      [...box.children].forEach(btn=>{btn.onclick=()=>pickSabRoom(btn.dataset.room);});
      const sub=document.getElementById('sabot-sub');
      if(sub)sub.textContent='每夜一次 · 抵达目标舱室后损毁设备 · 30 秒内未修复则维修进度 -5';
      document.getElementById('sabot').classList.remove('hide');
      SND.interact();
      return true;
    }
    function closeSabPick(silent){
      if(G)G.sabPick=null;
      const el=document.getElementById('sabot'); if(el)el.classList.add('hide');
      if(!silent)toast('已取消');
    }
    function pickSabRoom(rid){
      if(!G||!G.sabPick||!sabRoomOk(rid))return false;
      const sp=sabSpot(rid); if(!sp)return false;
      G.sabTarget=sp; G.sabPick=null;
      const el=document.getElementById('sabot'); if(el)el.classList.add('hide');
      const d=Math.hypot(sp.x-G.me.x,sp.y-G.me.y);
      toast('破坏目标：'+roomNameById(rid)+'「'+sp.label+'」· 进入舱室自动下手 · '+d.toFixed(0)+' 格');
      SND.interact();
      return true;
    }
    function damageRoom(a,rid,spot,ghost){
      /* ghost 模式（2026-11-07 用户裁定）：异形幽灵也能发动一次正统破坏。
         幽灵 !alive、且可能 downed，所以这两条只在活人路径上检查；
         alien / sabUsed / 房间合法性对两者同样生效。 */
      if(!a||(!ghost&&(!a.alive||a.downed))||(!a.alien&&!G.designMode)||(a.sabUsed&&!G.designMode))return false;
      if(!sabRoomOk(rid))return false;
      /* 落点由调用方决定（AI 抽一次就固定，玩家用手里的 sabTarget），
         没给才现抽 —— 否则同一帧里抽两次会出现"报的房间和设备对不上" */
      const sp=spot||sabSpot(rid); if(!sp)return false;
      /* 2026-11-18 用户裁定：修故障做的是**故障所在舱室对应任务点**的小游戏，不是"修电线"。
         破坏发生时就绑定一个同舱室任务点（抽签固定，否则每次打开小游戏都换玩法）。
         2026-11-20 用户裁定：配电室再被拆＝电路又坏，powerFixed 复位、全亮打回暗舱（否则再拆零收益）。 */
      const roomPts=M.points.filter(p=>roomIdAt(p.x,p.y)===rid);
      const pt=roomPts.length?M.points.indexOf(roomPts[Math.floor(Math.random()*roomPts.length)]):null;
      G.dmg.push({room:rid,x:sp.x,y:sp.y,label:sp.label,left:SAB_TIME,dur:SAB_TIME,by:a.i,
        pt:pt,born:evNow()});
      /* 2026-11-21 用户裁定「加强破坏」：破坏 → 该舱断电 15 秒（固定），
         变暗 + 门禁 2 秒扫描；修好该舱故障提前恢复（见 finishFix）。 */
      if(SKSanity.SABOTAGE&&SKSanity.SABOTAGE.outSec){
        if(!G.roomOut)G.roomOut={};
        G.roomOut[rid]=SKSanity.SABOTAGE.outSec;
        applyRoomOut();
        hear(sp.x,sp.y,'power',0.8);
      }
      if(rid==='power'&&G.powerFixed){
        G.powerFixed=false;
        if(G.lightState===1)G.lightState=0;
        /* 常态（0）下也要刷新：引擎/配电的"永久亮房"资格随 powerFixed 一起撤销 */
        refreshLight();
      }
      if(G.simMode&&G.simStats)G.simStats.sabotages++;
      logEvent('sabotage',{actor:a.i,room:rid,label:sp.label,
        x:+sp.x.toFixed(1),y:+sp.y.toFixed(1)});
      /* 设计者模式不消耗破坏次数：夜钟不走，sabUsed 一旦置真就永远修不回来，
         沙盒里只能破坏一次没法验「故障 → 维修 → 再故障」这条链。 */
      if(!G.designMode)a.sabUsed=true;
      a.sabRoom=null;a.target=null;a.path=null;
      if(!G.spectMode&&a===G.me)G.sabTarget=null;
      G.fx.push({type:'spark',x:sp.x,y:sp.y,t:1.6,dur:1.6});
      G.fx.push({type:'alarm',x:sp.x,y:sp.y,t:1.3,dur:1.3});
      hear(sp.x,sp.y,'power',1.0);
      SND.sabotage();
      /* 幽灵不可被活人看见 ⇒ 不写目击证据；故障、警报、声音、统计照常。 */
      if(!ghost)witnessAlienAction(a,a.x,a.y,6,'sabotage');
      /* 异形 AI 破坏诱杀决策（2026-11-22）：破坏完成后，有刀且无近身危险时在附近隐蔽处蹲守，
         等人类前来修故障时伏击（严格仅靠真实视野接敌，绝不透视）。 */
      if(!ghost&&a.alien&&a!==G.me&&a.knife>0&&SKSanity.AMBUSH){
        const amSpot=ambushSpotFor(rid,sp);
        if(amSpot){
          a._ambush={room:rid,x:sp.x,y:sp.y,spot:amSpot,until:evNow()+SKSanity.AMBUSH.dur};
        }
      }
      aiHear('sabotage',sp.x,sp.y,20,{actor:a});
      envNotice('fault',sp.x,sp.y,0.55);
      toast('警报：'+roomNameById(rid)+'「'+sp.label+'」被损毁 · 30 秒内修复，否则维修进度 -5');
      return true;
    }
    function startFix(a,d){
      if(!a||!d||G.dmg.indexOf(d)<0)return false;
      if(!a.alive&&!a.ghost)return false;
      /* 幽灵一律不能修故障（2026-11-01 用户裁定）：幽灵的 2 分额度只能花在
         剩余任务上，额度耗尽就游荡。故障是人类活人的活儿。 */
      if(a.ghost){if(a===G.me&&!G.spectMode)toast('幽灵不能修故障：先把手头的任务做完');return false;}
      const dur=a.ghost?FIX_TIME*1.6:FIX_TIME;
      a.doing=dur;a._dur=dur;a._doing='fix';a._fix=d;
      a.path=null;a.moving=false;a._fixGo=null;
      if(!G.spectMode&&a===G.me){toast((a.ghost?'幽灵维修故障「':'维修故障「')+d.label+'」· 连续 '+dur.toFixed(dur%1?1:0)+' 秒 · 移动会中断');SND.interact();}
      return true;
    }
    function finishFix(a){
      const d=a._fix;
      a._fix=null;a._doing=null;a.doing=0;
      if(!d||G.dmg.indexOf(d)<0)return;
      G.dmg.splice(G.dmg.indexOf(d),1);
      /* 同一座故障可能有好几个人在赶/在修：修好的一瞬间全部松手，
         不用把剩下的 10 秒站完，也别再往已经修好的设备跑。 */
      for(const x of G.agents){
        if(x===a)continue;
        if(x._doing==='fix'&&x._fix===d){
          x._doing=null;x._fix=null;x.doing=0;x.path=null;x.moving=false;
          if(!G.spectMode&&x===G.me)toast('故障已被队友修好，停止维修');
        }
        if(x._fixGo===d)x._fixGo=null;
      }
      /* 修好该舱室的故障 → 该舱断电立即结束（2026-11-21 用户裁定「可通过修复提前消失」） */
      if(d.room&&G.roomOut&&G.roomOut[d.room]>0){
        delete G.roomOut[d.room];
        applyRoomOut();
      }
      G.fx.push({type:'heal',x:d.x,y:d.y,t:1.2,dur:1.2});
      G.fx.push({type:'done',x:a.x,y:a.y,t:1.0,dur:1.0});
      /* 局内统计：幽灵修好的故障次数（与「幽灵任务」分开记） */
      if(a.ghost&&G.stats)G.stats.ghostFixes=(G.stats.ghostFixes||0)+1;
      if(G.simMode&&G.simStats&&a.ghost)G.simStats.ghostFixes++;
      /* 破坏遥测：故障被修掉（异形没拿到 -5），记录存活时长评估破坏威慑力 */
      if(G.simMode&&G.simStats){
        G.simStats.sabFixed++;
        G.simStats.sabFixSecSum+=Math.max(0,(d.dur||SAB_TIME)-(d.left||0));
        if(a.ghost)G.simStats.sabFixedByGhost++;
      }
      logEvent('fix',{actor:a.i,room:d.room,label:d.label,ghost:!!a.ghost,
        x:+d.x.toFixed(1),y:+d.y.toFixed(1)});
      /* 正向信任：看见别人把破坏修好 → +cred（异形伪装成维修也走这条路，这正是洗白）。
         坐标用**修的人**而不是故障点：故障位常贴在机器背后，目击者看得见人却"看不见那个点"，
         用 d.x/d.y 会让站在旁边的人收不到这条信任（与 taskDone / fake 同一口径）。 */
      if(!a.ghost)credBroadcast(a,'fixDone',a.x,a.y);
      if(!G.spectMode&&a===G.me)toast('故障已修复：'+roomNameById(d.room)+'「'+d.label+'」');
      SND.done();
    }
    /* 连续维修：所有站桩动作一旦移动就打断；计时到 0 才结算 */
    const STAND_ACT={task:'维修任务',fix:'故障维修',breaker:'拉闸',sab:'破坏设备',med:'取医疗包',ammo:'取子弹',revive:'施救',search:'搜查',qual:'领取物资申请单'};
    function tickDoing(a,dt){
      if(!(a.doing>0)){a._standDoing=null;a._moveHit=false;return;}
      if(a._standDoing!==a._doing){a._standDoing=a._doing;a._moveHit=false;}
      /* 真实位移（含一帧内走完整条短路径）或仍在沿路径移动都算打断 */
      if(a._moveHit||(a.moving&&a.path&&a.path.length)){
        const label=STAND_ACT[a._doing]||'动作';
        const wasDoing=a._doing;
        if(wasDoing==='task'||wasDoing==='fake'||wasDoing==='fix')noticeTaskAbandon(a,wasDoing);
        a.doing=0;a._doing=null;a._fix=null;a._rv=null;a._sv=null;a._standDoing=null;a._moveHit=false;
        a._taskPt=null;
        if(!G.spectMode&&a===G.me)toast('移动打断了'+label);
        return;
      }
      if(playerMiniGame(a))return;   /* 遮罩接管计时，避免双重递减 */
      if(a.doing>0&&outBlocksDoing(a)){
        /* 断电：小游戏暂停。每 1.5 秒提示一次，避免刷屏 */
        a._outT=(a._outT||0)-dt;
        if(a._outT<=0&&!G.spectMode&&a===G.me){toast('该舱室断电：维修暂停，来电后继续');a._outT=1.5;}
        return;
      }
      a.doing-=dt;
      if(a.doing<=0)finishDoing(a);
    }
    /* 小游戏遮罩（2026-11-05 试玩接入；2026-11-15 收窄到任务/故障两类）
       -------------------------------------------------------------
       维修任务点与故障维修开遮罩：玩通即结算，失败/中断即作废；
       施救、搜尸、领单、补给仍走站桩读秒；拉闸保留电闸小游戏。
       `?test` / 旁观 / 批量模拟一律不弹，保持无头断言与 1000 局可跑 —— 这是
       把 UI 交互从断言里摘出去，不是改判定。 */
    /* 此刻这个客户端会不会弹遮罩（提示文案与 playerMiniGame 共用同一套短路，
       避免"说玩通即完成、实际没弹"这种两套口径）。 */
    function miniGameOn(){
      return !!(global.SKMiniGame&&!G.simMode&&!SIM_RUN&&!TEST_RUN&&!G.spectMode);
    }
    /* 施救回到纯站桩；拉闸保留原有小游戏（2026-11-15 用户裁定）。
       领单 / 补给 / 搜尸 / 施救不弹遮罩。 */
    const NO_MG_ACT={sab:1,qual:1,med:1,ammo:1,search:1,revive:1};
    function playerMiniGame(a){
      if(a!==G.me||G.spectMode||G.simMode||SIM_RUN||TEST_RUN)return false;
      if(!global.SKMiniGame||!STAND_ACT[a._doing]||NO_MG_ACT[a._doing])return false;
      /* 领单 / 补给 / 搜尸 / 施救只读秒；拉闸保留电闸小游戏。
         小游戏用于维修任务 / 故障维修 / 电闸（2026-11-15 用户裁定）。 */
      /* 收尾阈值：onDone 把 doing 置成 0.001 交给下一帧 finishDoing，
         这里必须放行，否则会被当成"新任务"立刻重开一局遮罩。 */
      if(a.doing<=0.05)return false;
      if(a._mg)return true;
      a._mg=true;
      /* 按任务点选玩法：高难 8 个各占一型，普通按舱室与名称归类（表在 minigame.js）。
         2026-11-05：小游戏不再是限时关卡 —— 时长只是**保底**（到点自动完成），
         所以这里传 tier（决定步数与保底档），不再把 a.doing 当倒计时。 */
      /* 维修任务用自己那个任务点；**修故障用故障绑定的同舱室任务点**
         （2026-11-18 用户裁定：不再是"修电线"这一种）。老存档/异常数据没有 pt 时
         才退回原来的通用玩法。 */
      const fixPt=(a._doing==='fix'&&a._fix&&a._fix.pt!=null)?M.points[a._fix.pt]:null;
      const pt=(a._doing==='task'&&a._taskPt!=null)?M.points[a._taskPt]:fixPt;
      const tier=pt?(pt.label==='电路维修'?'circuit':(pt.kind==='hard'?'hard':'normal')):'normal';
      SKMiniGame.open(a._doing,{
        /* 修故障时标题保留"维修故障"，后面标出它对应哪个任务点的玩法 ——
           否则玩家在修故障却看到"靶道校准"会以为点错了。 */
        title:pt?((a._doing==='fix'?'维修故障 · ':'')+pt.label):(STAND_ACT[a._doing]||'任务'),
        label:pt?pt.label:null,
        tier:tier,
        onDone:function(){ a._mg=false; a.doing=0.001; },
        onCancel:function(){
          a._mg=false; a.doing=0; a._standDoing=null;
          a._doing=null; a._fix=null; a._rv=null; a._sv=null; a._taskPt=null;
          if(!G.spectMode&&a===G.me)toast('任务中断：进度清零，需要重做');
        }
      });
      return true;
    }
    function dmgTick(dt){
      if(!G.dmg.length)return;
      for(let i=G.dmg.length-1;i>=0;i--){
        const d=G.dmg[i];
        d.left-=dt;
        if(d.left>0)continue;
        /* 天亮后不再追罚：dawn 会清掉剩余故障，这一夜算白干但不扣分 */
        if(G.t>0.05){
          G.prog=Math.max(0,G.prog-SKSanity.WIN.faultPenalty);
          /* 破坏遥测：-5 真正生效的次数（异形破坏的"命中"） */
          if(G.simMode&&G.simStats)G.simStats.sabHits++;
          G.fx.push({type:'alarm',x:d.x,y:d.y,t:1.4,dur:1.4});
          G.fx.push({type:'spark',x:d.x,y:d.y,t:1.0,dur:1.0});
          hear(d.x,d.y,'power',1.0);
          toast('故障未修复：'+roomNameById(d.room)+'「'+d.label+'」· 维修进度 -5');
        }
        G.dmg.splice(i,1);
        for(const a of G.agents){
          if(a._doing==='fix'&&a._fix===d){a._doing=null;a._fix=null;a.doing=0;}
        }
      }
    }
    /* 玩家异形的目标引爆：进入目标舱室即触发（2026-11-01 恢复）。
       破坏的是**任务点上的那台设备**（G.dmg 的坐标），但不需要走到它跟前 ——
       和 AI 侧同口径。 */
    function sabTick(){
      const me=G.me;
      if(G.t<=0||(!me.alien&&!G.designMode)||!me.alive||me.downed||me.detained||(me.sabUsed&&!G.designMode))return;
      const t=G.sabTarget;
      if(!t)return;
      if(!sabRoomOk(t.room)){G.sabTarget=null;return;}
      if(roomIdAt(me.x,me.y)===t.room||Math.hypot(me.x-t.x,me.y-t.y)<SAB_RANGE)
        damageRoom(me,t.room,t);
    }
    
    /* 夜间见闻：只记录真的进过的房间和视距内看见的人。
       会议发言全部从这些事实里生成，才不会前言不搭后语。 */
    function trackNight(a){
      /* 与玩家一致：做小游戏 / 看全屏遮罩时视觉被 UI 遮住，既不记人也不记时间线。
         例外见 canObserve：濒死被拖动时玩家仍有视野，AI 也必须有（R20.4）。 */
      if(!canObserve(a))return;
      const rid=roomIdAt(a.x,a.y);
      if(rid!=='corridor'&&rid!=='unknown'){
        a.nRoom=rid;
        /* 2026-11-21：本夜各舱停留时长（异形编口供用：说"待得最久的地方"最容易对上目击记忆） */
        a._stay=a._stay||{};
        a._stay[rid]=(a._stay[rid]||0)+1;
      }
      if(!a.nSeen)a.nSeen={};
      if(!a.mind)mindReset(a);
      /* 记忆范围也走实际视野：同亮舱整间 / 亮走廊整条 / 7 格手电锥 / 近身圆。
         旧的 a.alien?8:5.5 是 AI 专属扫描半径，玩家能看见的人它却记不住，
         又是一处"AI 和玩家玩的不是同一个游戏"。 */
      const scanR=Math.max(HUMAN_LIGHT_R,sightRangeAt(a.x,a.y));
      for(const w of G.agents){
        if(w===a||!w.alive||w.downed)continue;
        if(Math.hypot(w.x-a.x,w.y-a.y)>scanR)continue;
        if(aiCanSee(a,w.x,w.y,scanR)){
          a.nSeen[w.i]=(a.nSeen[w.i]||0)+1;
          /* ---- 回避可观察（2026-11-02）----
             「白天说怀疑我 → 夜里绕开我」原本只有行为、没有观察端。
             现在**被回避的人自己**会注意到：他刚才明明能走过来，却拐了个弯。
             弱证据（0.10）、每夜每人一次、只在看得见时记 —— 不能变成"谁躲谁可疑"。 */
          const AV=SKSanity.AVOID;
          if(w._avoidHuman===a.i&&Math.hypot(a.x-w.x,a.y-w.y)<=AV.nearR){
            a.mind.avoidSeen=a.mind.avoidSeen||{};
            if(a.mind.avoidSeen[w.i]!==G.night){
              a.mind.avoidSeen[w.i]=G.night;
              const evA={kind:'saw_avoid',x:+w.x.toFixed(1),y:+w.y.toFixed(1),
                room:roomIdAt(w.x,w.y),subj:w.i,conf:0.45,src:'sight'};
              evPush(a,evA);
              susAdd(a,w.i,SKSanity.MAPPING.sawAvoid,'saw_avoid',evA);
              if(G.simStats)G.simStats.avoidSus=(G.simStats.avoidSus||0)+1;
            }
          }
          /* 目击时间线：同一个人每 3.5 秒最多记一条，供尸体关联与会议对质 */
          const last=a.mind.seenT[w.i]||-99;
          if(evNow()-last>=3.5){
            a.mind.seenT[w.i]=evNow();
            /* ox/oy = **目击者自己**当时的位置；lit = 目击者所在舱室当时是否亮着。
               两条都是给「在场反驳 presence_deny」用的：
               只有我当时真在那间亮着灯的舱室，才谈得上"我没看见他"。 */
            evPush(a,{kind:'saw_agent',x:w.x,y:w.y,room:roomIdAt(w.x,w.y),subj:w.i,conf:0.8,
              src:'sight',ox:+a.x.toFixed(1),oy:+a.y.toFixed(1),
              lit:!!G.lit[roomIdAt(a.x,a.y)]});
          }
          /* 刀者红身：只有刚出刀的人会红 RED_BODY.dur 秒；人类没有刀，所以看到红光 = 确证异形。
             异形看到红光或破坏/假任务动作则记成队友（视野内真实可见，绝不透视）。 */
          if(a.alien&&w!==a&&(w.redT>0||w._doing==='sab'||w._doing==='fake')){
            markMate(a,w,w.redT>0?'saw_red':'saw_'+w._doing);
          }else if(!a.alien&&w.redT>0){
            /* 2026-11-21 用户裁定：0.5 秒的红光是**一瞬间的身体闪光**，
               只有「近身视野圆」或「手电锥正对着」才看得见 ——
               不享受"亮房整间可见"（一屋子人不会同时注意到半秒的红）。
               这条独立于普通视野判定（aiCanSee），否则亮房里等于全员确证。 */
            if(!redSpotVisible(a,w.x,w.y))continue;
            const lastRed=a.mind.redSeen[w.i]||-99;
            if(evNow()-lastRed>5){
              a.mind.redSeen[w.i]=evNow();
              /* 同样的证据分级（2026-11-02）：红光也得**足够近**才算看清，
                 隔远了只记得"那边有个人发红"，只加嫌疑、不写确证。 */
              /* 2026-11-21 用户裁定「视野+屏幕内即确证」：红光不再按 4.5 格分级；
                 2026-11-22 诊断旋钮 useDist=true 时恢复距离分级（与异形行为目击同一口径）。 */
              const RCF=SKSanity.CONFIRM||{};
              const near=RCF.useDist?(Math.hypot(a.x-w.x,a.y-w.y)<=(RCF.nearR||4.5)):true;
              const ev={kind:'saw_red',x:w.x,y:w.y,room:roomIdAt(w.x,w.y),subj:w.i,
                conf:near?0.9:0.55,src:'sight'};
              if(!near)ev.far=1;
              evPush(a,ev);
              /* 只留证据链（why.saw_red），分数由下方 trustCert(−999) 一次性给出 ——
                 旧写法把 −999 当嫌疑分扣一遍、再写确证，同一件事记两遍。 */
              susAdd(a,w.i,0.01,'saw_red',ev);
              if(near){
                /* 目击认错人：20% 概率认成现场另一个**看得见**的人（用户 2026-11-07 裁定） */
                const mis=misIdPick(a,w.i,w.x,w.y,SKSanity.CONFIRM.nearR+2);
                const kidx=mis?mis.i:w.i;
                const kobj=mis||w;
                a.mind.known[kidx]={t:ev.t,kind:'saw_red',room:ev.room,conf:0.9};
                trustCert(a,kidx,true);   /* 一切分数化：确证 = T −999 */
          trustMirror(a,kidx);
                a.mind.sus[kidx]=1;
                a.suspect=kidx;
                knownBump('saw_red', !!kobj.alien);
                if(mis)misIdBump(mis,w);
                knownOverride(a,kidx);
              }else if(G&&G.simStats)G.simStats.farSight=(G.simStats.farSight||0)+1;
            }
          }
        }
      }
    }

    /* ---------------- AI 认知层（感知 / 记忆 / 推理） ----------------
       所有判断只来自 AI 自己看见、听见或搜查到的事实；不读取 alien 身份。
       证据 → 嫌疑分 → 行为（报告 / 开枪 / 投票）与会议语料。 */
    /* 方案 A 第 6 项：MEM_MAX 与认知链 23 个函数真源在 js/t2/ai.js。 */
    const EV_W={saw_knife:0.75,saw_shot:0.55,saw_pipe:0.7,saw_sabotage:0.65,
      saw_bot:0.6,saw_breaker:0.32,saw_drag:0.22,saw_drag_away:0.45,saw_detain:0.6,saw_red:0.85,
      saw_fake_task:0.30,saw_task_abandon:0.14,
      heard_knife:0.18,heard_shot:0.16,heard_scream:0.22,heard_power:0.14,
      heard_robot:0.12,heard_pipe:0.2,heard_door:0.04,heard_detain:0.6,heard_drag:0.12,
      env_lights:0.1,env_fault:0.12,env_robot:0.14};

    /* ---------------- 对局事件流 / 回放采样（只记录，不参与任何判定） ----------------
       时间轴用 playT（真实模拟秒，会议期间不增长）排序；night / t 只用于展示
       “第几夜 · 夜里还剩多少秒”。事件与帧都做上限，异常长局也不会把内存拖爆。 */
    const EV_CAP=8000, FRAME_CAP=12000, FRAME_DT=0.5;
    function logEvent(kind,data){
      if(!G)return null;
      const e=Object.assign({kind:kind,night:G.night||0,
        pt:+(G.playT||0).toFixed(2),t:+Math.max(0,G.t||0).toFixed(1),
        actor:null,victim:null,room:null,x:null,y:null},data||{});
      const arr=(G.events=G.events||[]);
      if(arr.length<EV_CAP)arr.push(e);
      return e;
    }
    function recordFrame(){
      if(!G||G.simMode||G.over)return;
      const p=[];
      for(const a of G.agents){
        let x=a.x,y=a.y;
        if(!a.alive){
          if(a.bodyGone||a.deathCause==='vote'||a.bodyX==null)continue;
          x=a.bodyX;y=a.bodyY;
        }
        let f=(a.alive?1:0)|(a.downed?2:0)|(a.detained?4:0)|(a.drag!=null?8:0);
        p.push([a.i,+x.toFixed(1),+y.toFixed(1),f]);
      }
      const arr=(G.frames=G.frames||[]);
      if(arr.length<FRAME_CAP)arr.push({pt:+G.playT.toFixed(1),n:G.night,p:p});
    }
    /* 复盘/导出用的完整回放包：种子没有（对手都是 AI），所以直接存事件 + 位置帧 */
    function replayData(){
      return {
        v:1,game:(typeof SKConfig!=='undefined'&&SKConfig.version)||'返航录V3',
        savedAt:new Date().toISOString(),
        map:{w:M.bounds.w,h:M.bounds.h,rooms:M.rooms.length,pipes:M.pipes.length},
        result:{win:!!G.overWin,why:G.overWhy||'',prog:G.prog,winPts:WIN_PTS,nights:G.night},
        roster:G.agents.map(a=>({i:a.i,name:a.name,alien:!!a.alien,alive:!!a.alive,
          deathCause:a.deathCause||null,deathRoom:a.deathRoom||null})),
        events:(G.events||[]).slice(),
        frames:(G.frames||[]).slice()
      };
    }
    /* 跨夜嫌疑的「最后一夜有新增证据」时间戳：跟随保留下来的 sus */
    /* 证言可信度读值（缺省 = 没印象 = 0.5） */
    /* 2026-11-20「一切分数化」：可信度并入 T —— 说对话 = T 加分、说错/被识破 = T 减分。
       reliaOf 保留为读出视图（返回 T 的正端映射到 0.5 基准），供证言权重调用点不改。 */
    function reliaOf(a,i){
      /* 2026-11-21 并轴：证言可信度 = 0.5 + 信任盈余（T−prior，分）的线性映射，
         盈余 ±200 打满两端；硬确证态直接端点。 */
      const T=SKT2AI.trustRaw(a,i);
      const R=SKSanity.RELIA;
      if(Math.abs(T)>=SKSanity.AXIS.certFloor)return T<0?R.min:R.max;
      const p0=(G.priorT!=null)?G.priorT:SKSanity.AXIS.priorPool*(10/13);
      const surplus=Math.max(-SKSanity.AXIS.cap,Math.min(SKSanity.AXIS.cap,T-p0));
      return Math.max(R.min,Math.min(R.max,R.base+surplus/SKSanity.AXIS.cap*0.45));
    }
    function reliaAdd(a,i,w,reason){
      if(!a||i==null||i===a.i||!G||!w)return;
      /* RELIA 的 ± 权重（0~1）折成 T 的 ± 修正：×50 → 分（caughtLie 0.2→10 分档，
         与 MAPPING.cap=15 同量级，不抢主证据的戏） */
      axisAddT(a,i,w*50*(SKSanity.AXIS.scoreMul!=null?SKSanity.AXIS.scoreMul:1));
      /* 影子字段（只读兼容）：门禁夹具直接读 mind.reliability；不参与判定 */
      if(!a.mind.reliability)a.mind.reliability={};
      const R2=SKSanity.RELIA;
      const rs=a.mind.reliability[i]==null?R2.base:a.mind.reliability[i];
      a.mind.reliability[i]=Math.max(R2.min,Math.min(R2.max,rs+w));
      if(G.simStats){
        G.simStats.reliaWrites=(G.simStats.reliaWrites||0)+1;
        if(reason)G.simStats.reliaBy=Object.assign(G.simStats.reliaBy||{},{[reason]:
          ((G.simStats.reliaBy&&G.simStats.reliaBy[reason])||0)+1});
      }
    }
    /* 情绪记忆（2026-10-31）：AI 会记仇也会记恩。
       grudge：被谁当众咬过 → 投他更容易、会上反咬他；
       trust：被谁当众护过 → 更愿意跟他的票、替他说话。
       强度都按性格缩放（激进记仇更狠，社交记恩更深），见 SKTrait.C。 */
    /* 2026-11-20「一切分数化」：情绪也只留一本 E。感恩 +、记仇 −，
       性格系数照旧（激进记仇更狠、社交记恩更深），但不再有 trust/grudge 双账。 */
    /* E 情绪统一写入（2026-11-21 用户裁定「情绪 = 短期信任账」，量纲 ±100）：
       决策读 T+E 合成（effT），E 每夜快衰减（×0.6）。 */
    function emoAdd(a,i,w,reason){
      if(!a||i==null||i===a.i||!G||!w)return;
      if(!a.mind)mindReset(a);
      if(!a.mind.E)a.mind.E={};
      const AXE=SKSanity.AXIS;
      const mulE=SKSanity.AXIS.scoreMul!=null?SKSanity.AXIS.scoreMul:1;
      a.mind.E[i]=Math.max(-100,Math.min(100,(a.mind.E[i]||0)+w*mulE));
      if(G.simStats){G.simStats.emoWrites=(G.simStats.emoWrites||0)+1;
        if(reason)G.simStats.emoBy=Object.assign(G.simStats.emoBy||{},{}),
          G.simStats.emoBy[reason]=(G.simStats.emoBy[reason]||0)+1;}
    }
    function grudgeAdd(a,i,w){
      if(!a||i==null||i===a.i||!G)return;
      if(!a.mind)mindReset(a);
      if(!a.mind.E)a.mind.E={};
      const old=a.mind.E[i]||0;
      const gain=w*SKTrait.C.grudgeGain(a)*100;   /* 0~1 权重 → ±100 情绪量纲 */
      a.mind.E[i]=Math.max(-100,Math.min(100,old-gain));
      /* 影子字段（只读兼容）：门禁夹具直接读 mind.grudge；不参与判定 */
      if(!a.mind.grudge)a.mind.grudge={};
      a.mind.grudge[i]=Math.min(2,(a.mind.grudge[i]||0)+gain);
    }
    function trustAdd(a,i,w){
      if(!a||i==null||i===a.i||!G)return;
      if(!a.mind)mindReset(a);
      if(!a.mind.E)a.mind.E={};
      const old=a.mind.E[i]||0;
      const gain=w*SKTrait.C.trustGain(a)*100;
      a.mind.E[i]=Math.max(-100,Math.min(100,old+gain));
      /* 影子字段（只读兼容）：门禁夹具直接读 mind.trust；不参与判定 */
      if(!a.mind.trust)a.mind.trust={};
      a.mind.trust[i]=Math.min(2,(a.mind.trust[i]||0)+gain);
    }
    /* 个人情绪分读出（0~1 视图 = E/100）；夹具直写影子 trust/grudge 时回灌读出 */
    function emotionOf(a,i){
      if(!a||i==null||!a.mind)return 0;
      const ev=a.mind.E||{};
      const cur=ev[i]||0;
      if(!cur){
        const tr=(a.mind.trust&&a.mind.trust[i])||0;
        const gr=(a.mind.grudge&&a.mind.grudge[i])||0;
        if(tr||gr)return Math.max(-1,Math.min(1,tr-gr));
      }
      return Math.max(-1,Math.min(1,cur/100));
    }
    /* 恩人不过票：净情绪分 ≥ 0.8 就很难再把票投给他 */
    function isPatron(a,i){
      return emotionOf(a,i)>=0.8;
    }
    /* ---- 正向信任 cred（2026-11-01）----
       和 trust / grudge 完全分开的第三条通道：
         trust = "他帮过我"     —— 情绪，来自当众辩护
         grudge= "他咬过我"     —— 情绪，来自被指控
         cred  = "他干的是正经事" —— 观察，来自可被目击的正经行为
       这一条是异形伪装的**兑现口**：演得像，cred 就涨，之后没人愿意指控它。
       数值全部来自 SKSanity.WITNESS 表，这里只负责写。 */
    function credAdd(a,i,w,reason){
      if(!a||i==null||i===a.i||!G||!w)return;
      if(!a.mind)mindReset(a);
      /* 2026-11-21 用户第三批裁定：正向行为 = T 加分（WITNESS 表，单位=分）。
         分值抑制 ×0.75（表格原值不动）；确证 ∓999 不经过这里。 */
      w=w*(SKSanity.AXIS.scoreMul!=null?SKSanity.AXIS.scoreMul:1);
      const appliedC=SKT2AI.budgetT(a,i,w,reason);
      if(!appliedC)return;               /* 本夜 3 个目击事件名额已满且分值更小 */
      axisAddT(a,i,appliedC);
      if(G.simStats){
        const tag=(G.agents[i]&&G.agents[i].alien)?'A:':'H:';
        const tb=G.simStats.tOut||(G.simStats.tOut={});
        tb[tag+'+'+(reason||'?')]=(tb[tag+'+'+(reason||'?')]||0)+appliedC;
      }
      /* 影子（只读兼容）：cred 视图 = (T − prior) / 200，clamp ±1 */
      if(!a.mind.cred)a.mind.cred={};
      const p0=(G.priorT!=null)?G.priorT:SKSanity.AXIS.priorPool*(10/13);
      a.mind.cred[i]=Math.max(-1,Math.min(1,((a.mind.T||{})[i]||0)-p0)/SKSanity.AXIS.cap);
      /* credWhy 只作证据来源记录（发言 / 门禁读种类），不是分数账本 */
      if(reason){
        const cw=a.mind.credWhy||(a.mind.credWhy={});
        const arr=cw[i]||(cw[i]=[]);
        arr.push({kind:reason,night:G.night,w:+w.toFixed(1)});
        if(arr.length>8)arr.shift();
      }
      trustMirror(a,i);
      evalAlmost(a,i);
    }
    /* 信任的**聚焦选择器**（2026-11-03，与 topSus 对称）。
       以前只有"谁最可疑"、没有"谁最可信"，于是 cred 只能少做坏事（不咬 / 弃票），
       永远不能多做动作（不跟、不护送、不背书）。实测每局已有 0.96 对过了
       almost.friend 的分数门槛，却没有任何一处代码把它读成一个决定。
       `known` 的人**永远不进这个表** —— 信誉再高也洗不掉亲眼所见。 */
    function topCred(a,min){
      /* 2026-11-21 用户第三批裁定：CRED 移除，背书对象改读 **T 相对先验的盈余**。
         门槛 = 准-确证人类线（200）；mind.T 遍历，硬确证/队友/明牌排除。 */
      if(!a||!a.mind||!a.mind.T)return null;
      const th=min==null?SKSanity.trustEndorseAt():min;
      let best=null,bi=null;
      for(const k in a.mind.T){
        const i=+k,v=((a.mind.T||{})[k]||0)-((G.priorT!=null)?G.priorT:SKSanity.AXIS.priorPool*(10/13));
        if(v<th)continue;
        if(a.mind.known&&a.mind.known[k])continue;
        if(!a.alien&&a.mind.knownHuman&&a.mind.knownHuman[k])continue;
        const t2=G.agents[i];
        if(!t2||!t2.alive||t2.downed)continue;
        if(best==null||v>best){best=v;bi=i;}
      }
      if(bi==null)return null;
      const kinds={};
      for(const e of ((a.mind.credWhy||{})[bi]||[]))if(e.kind)kinds[e.kind]=1;
      return {i:bi,score:best,kinds:Object.keys(kinds)};
    }
    /* 服从力：被点名的人有多信这位领袖（0~1）。
       分母直接用 almost.friend 的门槛 —— "我把他当基本是好人"才可能照他的安排走，
       于是**领袖感挂在信任的聚集上**，而不是挂在一个新数值上。 */
    function obeyTrustMul(a,leaderSeat){
      if(!a||leaderSeat==null)return 0;
      const g=SKSanity.trustObeyGate()||1;
      return Math.max(0,Math.min(1,credOf(a,leaderSeat)/g));
    }
    /* ---- 讨论 → 关系（2026-11-01）----
       warm 是"聊得来"：一起咬过同一个人、或者他替我辩护过。
       只用于空闲时的同行偏好，**不参与投票**（避免变成第二套信任分）。 */
    function warmAdd(a,i,w){
      if(!a||i==null||i===a.i||!w)return;
      if(!a.mind)mindReset(a);
      if(!a.mind.warm)a.mind.warm={};
      a.mind.warm[i]=Math.min(1,(a.mind.warm[i]||0)+w);
    }
    /* 空闲时想找的人：14 格内、warm 最高的活人（没有就返回 null） */
    function warmMate(a){
      if(!a||!a.mind||!a.mind.warm)return null;
      const W=SKSanity.WARM;
      let best=null,bw=W.minWarm;
      for(const k in a.mind.warm){
        const v=a.mind.warm[k];
        if(v<bw)continue;
        const t=G.agents[+k];
        if(!t||t===a||!t.alive||t.downed||t.detained)continue;
        if(Math.hypot(t.x-a.x,t.y-a.y)>W.range)continue;
        bw=v;best=t;
      }
      return best;
    }
    /* 追责（2026-11-01）：投票公布后清算带节奏的人。
       逐出的是异形→投对的加信誉；逐出的是人类→投错的扣信誉，带头者还记嫌疑。
       第一个公开指控者(meet.ctx.lead)权重最高，跟票按 voterMul；诬陷成功收益大，
       但被证伪后带头者自己变下一个目标。玩家席位的公开点名同样写 ctx.lead。 */
    function settleAccountability(cand){
      if(!cand||!G.meet)return;
      const A=SKSanity.ACCOUNT, R=SKSanity.RELIA, m=G.meet, votes=m.votes||{};
      const wasAlien=!!cand.alien;
      const voters=[];
      for(const k in votes)if(votes[k]===cand.i)voters.push(+k);
      /* 带头者 = 第一个**有依据地**公开指控这个人的人。
         ⚠ 2026-11-18 修：旧实现读 `m.lead`，而 lead 从来没写在 `m` 上 ——
         它写在 `m.ctx.lead`（见 buildMeetCtx：门槛是 `accuseWhy.solid`）。
         于是 `leadMul 2.2` 恒落在「第一个投票的人」身上，而第一个投票只说明他手快，
         不说明他带节奏。扩散追责的加减分必须给对人，所以先修这条。 */
      const ctxLead=(m.ctx&&m.ctx.lead&&m.ctx.lead[cand.i]!=null)?m.ctx.lead[cand.i]:null;
      const lead=(ctxLead!=null&&G.agents[ctxLead])?ctxLead:(voters.length?voters[0]:null);
      if(lead==null)return;
      /* 带头但弃权/没投的人同样要被清算 —— 带节奏的是他，不是跟票的 */
      if(voters.indexOf(lead)<0)voters.push(lead);
      /* 频繁带节奏的递进（R14.8）：**不新增计数器** —— 读观察者自己"听过的公开指控"
         那条整局滑窗（R11.7 的 mind.heard）。同一个人在我耳边带过 ≥spamAt 次节奏，
         往后每一笔负分按档放大（封顶 3 档，因为 cred 本身夹在 floor −0.5，再乘也只是饱和）。 */
      const spamMul=(w,vi)=>{
        const h=(w.mind&&w.mind.heard)||[];
        let n=0;
        for(const x of h)if(x&&x.by===vi)n++;
        const over=n-A.spamAt;
        return over>0?1+A.spamMul*Math.min(3,over):1;
      };
      /* 2026-11-21 用户第三批裁定：翻牌回填只落 **T** ——
         咬对（目标是异形）→ 公开指控过他的人 **+50**；咬错（目标是人类）→ **−30**；
         投票投错**不回填 T**（别人不知道谁投的），投票者只吃被冤者的记仇情绪（E）。
         带头者吃频率递进；全场对带头冤枉人的消极情绪走 E（煽动的另一面）。 */
      const accusers=(m.ctx&&m.ctx.lead&&m.ctx.lead[cand.i]!=null)
        ?G.agents.filter(x=>x&&x.alive&&!x.downed&&x.accuse===cand.i&&x.i!==cand.i).map(x=>x.i):[];
      if(voters.indexOf(lead)<0)voters.push(lead);
      /* 2026-11-21 用户原文「如果发现有**一个人**带节奏」：翻牌回填只结算 lead。
         旧写法把"所有公开指控过他的人都算一遍"（6 指控者 × 11 观众 = 66 次/局，
         每局 −1278 分噪声）。 */
      const accSet={}; accSet[lead]=1;
      for(const vi of Object.keys(accSet)){
        const src=G.agents[vi];
        if(!src)continue;
        const isLead=(vi===lead);
        const sp=isLead?spamMul(src,vi):1;
        for(const w of G.agents){
          if(w===src||w===cand||!w.alive||w.downed||!w.mind)continue;
          if(wasAlien){
            credAdd(w,vi,A.correct*A.leadMul,'right_lead');
            reliaAdd(w,vi,R.leadRight,'lead_right');   /* 他带对了 → 以后他说的话更值钱 */
          }else{
            credAdd(w,vi,A.wrong*(sp),'wrong_lead');
            reliaAdd(w,vi,-R.leadWrong,'lead_wrong');
            emoAdd(w,vi,A.wrongLeadEmo,'wrong_lead');  /* 全场对带头冤枉人的消极情绪 */
          }
        }
      }
      for(const vi of voters){
        const src=G.agents[vi];
        if(!src)continue;
        /* 投票者不回填 T；被冤者对投票者记仇（E），异形翻车时给保过他的人回溯（下段保留） */
        if(!wasAlien)emoAdd(cand,vi,A.voterEmo,'voted_me');
      }
      /* 元推理（F2）：被驱逐的**真是异形** → 当初公开替他辩护的人要被回溯算账，
         同时给他一次「我上次看走眼了」的发言机会。这条与 known 覆盖规则配合，
         自然会演出「昨天保他、今天咬他」。 */
      if(wasAlien&&m.defenseLog){
        for(const k in m.defenseLog){
          const def=G.agents[+k];
          const v=m.defenseLog[k];
          if(!def||def===cand||!def.alive||def.downed||!def.mind)continue;
          if(v&&v[cand.i]==null)continue;
          /* 软联盟（META）：**反复**替这个人说话的，比只说过一次的更可疑 ——
             「你俩一路在互相保」是真人局最常用的读法，但它只能当弱证据。 */
          const M=SKSanity.META;
          const allyN=(def.mind.ally&&def.mind.ally[cand.i])||0;
          const strong=allyN>=M.allyCount;
          const wgt=strong?M.allySus*M.allyMul:0.18;
          const kind=strong?'ally_revealed':'defended_revealed';
          for(const w of G.agents){
            if(w===def||w===cand||!w.alive||w.downed||!w.mind)continue;
            susAdd(w,def.i,wgt,kind,
              {kind:kind,x:0,y:0,room:null,conf:0.6,src:'vote',subj:def.i});
          }
          def._retract=cand.i;
          if(G.simStats){
            G.simStats.retractCount=(G.simStats.retractCount||0)+1;
            if(strong)G.simStats.allyRevealed=(G.simStats.allyRevealed||0)+1;
          }
        }
      }
      logEvent('account',{victim:cand.i,alien:wasAlien,lead:lead,voters:voters.length});
    }
    /* 口供史（F6）：每个 AI 记自己**对外声称过**的位置，跨夜留最近 3 次。
       与 `mem`（我看见谁在哪，客观）严格分开：这里是「谁声称自己在哪」。
       只进语料，不产生任何嫌疑。 */
    function recordClaim(a,al){
      if(!a||!al||!G)return;
      if(!a.mind)mindReset(a);
      const h=a.mind.claimHist||(a.mind.claimHist=[]);
      h.push({night:G.night,room:al.room,roomId:al.roomId||null});
      if(h.length>3)h.shift();
    }
    /* 辩护记账：谁替谁说过话（跨会议保留，翻身份后回溯用） */
    function defenseNote(def,tgt){
      if(!def||!tgt||def===tgt||!G||!G.meet)return;
      const m=G.meet;
      m.defenseLog=m.defenseLog||{};
      const rec=m.defenseLog[def.i]||(m.defenseLog[def.i]={});
      rec[tgt.i]={night:G.night};
      /* 软联盟计数（2026-11-02）：**反复替同一个人说话**才算，一次不算。
         这是"读人"最保守的一档 —— 不做传递闭包，也不做"共同指控"的连坐。 */
      if(def.mind){
        if(!def.mind.ally)def.mind.ally={};
        const cap=SKSanity.META.noteCap;
        def.mind.ally[tgt.i]=Math.min(cap,(def.mind.ally[tgt.i]||0)+1);
      }
    }
    /* 目击强度的**情境抽样**（2026-11-05 二组）
       同一个动作，不同目击者记住的确定程度本来就不一样；但差别只能由
       **当时可观察的情境**决定，不能由性格、阵营或"谁更信谁"决定：
         · 当时有几个人在场 —— 人越多，每个人的注意力越被摊薄
         · 是否断电 —— 只剩轮廓和声音，细节记不实
         · 附近是否刚出过事 —— 注意力被现场拉走，事后回忆是残的
       返回夹在 [0.72, 1.10]：它是**证据强度**的修正，不是新的判定层，
       不会把任何人推过或拉下 `ALMOST.foeSus` 的门槛（门槛判定仍看累积与种类）。
       末尾那点抖动是「当时恰好注意到哪一部分」的抽样，不是硬加噪声：
       幅度 ±6%，量级由上面三条情境决定，不由随机数决定。 */
    function witnessCtxMul(x,y,nSeen){
      let m=1;
      const n=Math.max(1,nSeen|0);
      if(n>1)m-=Math.min(0.16,(n-1)*0.04);
      if(G.lightState===2)m-=0.14;
      const now=evNow(), L=SKSanity.NIGHT.len, arr=G.events||[];
      let near=0;
      /* 事件流是**按时间追加**的：从尾部往前扫，超过 8 秒就停，
         不再每次广播都把上万个事件走一遍（1000 局会因此慢 50%）。 */
      for(let k=arr.length-1;k>=0;k--){
        const e=arr[k];
        if(!e)continue;
        if(e.night!==G.night){ if(e.night<G.night)break; else continue; }
        if(e.t==null)continue;
        const at=L-e.t;
        if(at>now)continue;
        if(now-at>8)break;
        if(e.x==null||e.y==null)continue;
        if(e.kind!=='knife'&&e.kind!=='bot_hit'&&e.kind!=='bot_down'&&
          e.kind!=='breaker'&&e.kind!=='sabotage')continue;
        if(Math.hypot(e.x-x,e.y-y)>8)continue;
        near++;
      }
      if(near)m-=Math.min(0.12,near*0.04);
      return m;
    }
    function witnessConfMul(x,y,nSeen){
      const base=witnessCtxMul(x,y,nSeen);
      return Math.max(0.72,Math.min(1.10,base*(0.94+Math.random()*0.12)));
    }
    /* 把一次"正经行为"广播给所有**真的看得见**的活人（异形也会看见，但它不用）。
       radius 用行为发生点的真实目击半径，亮房远处的人也算数。 */
    function credBroadcast(actor,kind,x,y){
      const w0=(SKSanity.WITNESS||{})[kind];
      if(!w0||!actor)return;
      const R=Math.max(6,Math.min(14,sightRangeAt(x,y)));
      const seen=[],foes=[];
      for(const w of G.agents){
        if(w===actor||!w.alive||w.downed||w.detained||!w.mind)continue;
        if(attention(w)!=='online')continue;
        if(Math.hypot(w.x-x,w.y-y)>R)continue;
        if(!aiCanSee(w,x,y,R))continue;
        /* 一体两面（2026-11-05 用户裁定）：同一个动作 —— 人类目击者加**信任分**，
           异形目击者加**同等数值的敌对分**。分值必须一样，否则"换个视角看同一件事"
           就是两套账。已经认出的队友除外：异形知道自己人，这不算读心。 */
        if(w.alien){ if(!isMate(w,actor.i))foes.push(w); continue; }
        seen.push(w);
      }
      const nAll=seen.length+foes.length;
      /* 2026-11-05 二组：以前这一圈人都拿**完全相同**的 w0。
         现在按当时的可见情境**各自抽样** —— 同一场演出，站在近处没被挡的人记得更实，
         断电时旁边又刚出过事的人只记得"他好像干了点什么"。
         情境因子每场算一次，抽样每人各自一次（只有抽样是随机的，量级由情境定）。 */
      const base=witnessCtxMul(x,y,nAll);
      const jit=function(){return Math.max(0.72,Math.min(1.10,base*(0.94+Math.random()*0.12)));};
      /* 一体两面的**同一笔写入**（2026-11-21 两轴合成收口）：
         人类与异形目击者记同一方向的 T 加分（"他干了件正经事"），
         敌对方向在读出端按阵营各自导出 —— 人类看 T 负端（beliefOf），
         异形看 T 正端（axisThreat：越像人类越是目标）。
         旧写法给异形观察者走 susAdd（T 负端），方向是反的：
         异形看见有人做任务，结论应是"更像船员 = 更优先处理"，
         记成"更可疑"等于把目标越推越远。 */
      for(const w of seen.concat(foes)){
        /* 2026-11-22「错误率扩散到合法行动」：所有正经行为的信任写入都可能记错人 ——
           有 10~20% 概率把这份记忆挂到同舱另一名成员头上（人类目击者记错好人、
           异形目击者记错"谁像船员"）。确证档 misIdPick 不动，这里只在 credBroadcast 生效。 */
        const misAct=actionMisIdPick(w,actor.i,x,y);
        const tgt=misAct?misAct.i:actor.i;
        if(misAct&&G.simStats)G.simStats.actionMisWrites=(G.simStats.actionMisWrites||0)+1;
        /* 目击拿子弹 → 小幅恐慌情绪（2026-11-21 用户裁定）；归属跟随混淆后的 tgt */
        if(kind==='lootBullet'&&SKSanity.EMOTE)
          emoAdd(w,tgt,SKSanity.EMOTE.lootBulletPanic||-20,'panic_loot');
        const v=w0*jit();
        /* 2026-11-21 平衡修（去透视）：假装做任务 / 假装维修对**远处目击者**就是"做任务"
           （+15 表面分）；只有 2.5 格内才看得穿（−25，why='fakeWork'）。
           旧实现让所有目击者一律记 −25 —— 等于引擎替目击者判断"这是假的"，
           异形每晚 2~3 次假动作就被全场记死（100 局异形 0%）。 */
        if((kind==='fakeWork'||kind==='fakeRepair')&&Math.hypot(w.x-x,w.y-y)>2.5){
          credAdd(w,tgt,SKSanity.WITNESS.taskDoing*jit(),'taskDoing');
          continue;
        }
        if(kind==='taskDoing'){
          /* 同夜同观察者对同一人最多 2 次（沿用"去重"口径）——
             否则一晚 4 个任务 ×15 直接顶到准-确证人类线（100 局实测） */
          const K='td:'+tgt;
          w._tdN=w._tdN||{};
          w._tdN[G.night]=w._tdN[G.night]||{};
          const n=w._tdN[G.night][K]||0;
          if(n>=2)continue;
          w._tdN[G.night][K]=n+1;
        }
        if(kind==='lootBullet'){
          /* 负分行为（拿子弹）：走 susAdd 留 why 依据，会议里可据此质疑 */
          susAdd(w,tgt,-v,'loot_bullet',{kind:'loot_bullet',x:x,y:y,
            room:roomIdAt(x,y),conf:0.6,src:'sight',subj:tgt});
        }else credAdd(w,tgt,v,kind);
      }
    }
    /* ---- 准-确证评估（2026-11-01）----
       双向：foe「这人基本就是异形」/ friend「这人基本是好人」。
       条件：sus（或 cred）过线 + **证据种类 ≥2** + 至少一条来自最近两夜。
       任一条不成立就把条目删掉 —— 准-确证是**可推翻**的，这正是它与 known 的区别。
       注意：构陷（heard_frame）只能加 sus，达不到「种类 ≥2」；伪装（fakeWork）可以
       攒出 friend，这是设计目的（演出总有破绽，所以 fakeWork 的 cred 略低于真做）。 */
    /* 确证写入后的**硬覆盖**：亲眼看见的事实覆盖一切统计性印象。
       · 删 almost.friend、清 cred（此后洗白机制对他一律失效）
       · trust 不清 —— 那是「他帮过我」的情绪，和「他是异形」不冲突，
         清掉反而抹掉「昨天护他、今天咬他」这场戏
       · 写一条 almost.foe（若没有），让行为侧立刻进入「基本确定」档 */
    /* 反向证据：目击到某人案发时在别处，降低普通嫌疑；但不会抹掉自己的确证。 */
    /* ---- 时间线拆谎（2026-11-01）----
       数学在 SKSanity.checkAlibi（纯函数），这里只负责取窗口与对局状态。
       旧写法是「∃ 一条不匹配 → 定罪」，会拿 30 秒前的旧位置否定现在的口供；
       现在：窗口内**有一条对得上就不定罪**，窗口内一条记录都没有就闭嘴。 */
    /* 方案 A 第二批：真源已外提 js/t2/ai.js，状态沿用 _t.G()；保留函数声明作薄委托。 */
    /* 口供口径的时间窗：说「刚才」只比最近 20 秒；说「一直/整晚」比整夜；
       没说时段按默认 45 秒。口供说的是哪个时段，就只核对那一段。 */
    /* 记一笔「口供对不上」：顺带统计触发次数与分路明细，供蒙特卡洛对照。
       （误判口径不在这里统计 —— 见 checkAlibi 的 falseContradictions：
        「窗口内同时存在匹配记录」才算旧量词会冤枉人的一次。） */
    /* 只统计、不改行为：用**旧量词**（后 24 条 + 45 秒窗口 + 存在一条不匹配就定罪）
       重算一遍，看看这条修之前每局会冤枉多少人 —— 报告里要能对比出修的量。 */
    /* 方案 A 第二批：真源已外提 js/t2/ai.js（susOf / topSus），状态沿用 _t.G()；
       此处保留同名函数声明作薄委托，下游调用零改动。 */
    /* ---- 准-确证的读取口（2026-11-01）---- */
    /* 准-确证目标：没有 known 时，用它来点名（说「我基本确定」，不是「我确定」） */
    /* 确证目标：亲眼见过异形专属行为的人，不再靠嫌疑分猜。
       返回 {i,score,why,known}，known 里带确证类型（saw_pipe / saw_knife / saw_red…）。 */
    /* 准-确证也能当开枪依据：sus 没到性格门槛，但「基本确定」可以推一把 */
    /* 视野：人类 = 亮房照明 + 手电锥 + 近身圆；异形拿同一只手电（锥形与距离完全一致），
       只有近身圆更长。数值全在 `SKSanity.SIGHT`（2026-11-03 外提）。
       用户裁定：人类近身 **2.3 格**（2026-11-05 由 2.8 收窄）、异形暗区近身 **3.5 格**
       （旧版只能写成 `HUMAN_DARK_R × 10/9 ≈ 3.11`，改一次要反推乘法，现在直接给数值）。
       异形不再有 360° 远视野，AI 的视距上限也与人类统一。 */
    const SGT=SKSanity.SIGHT;
    const HUMAN_LIGHT_R=SGT.humanLightR;
    const HUMAN_DARK_R=SGT.humanDarkR;               /* 人类近身圆视野 */
    const ALIEN_DARK_R=SGT.alienDarkR;               /* 异形近身圆视野（唯一调参点） */
    /* ================= 注意力三态（2026-11-05 · A 批前置）=================
       用户裁定：小游戏替代站桩，**正在做小游戏的人视觉被 UI 遮住**，听觉保留。
       attention(actor) 是所有「t 时刻看见 X」的前置条件，只有三态：
         'suspend' 会议 / 结算 / 死亡 / 倒地 / 拘留 —— 不产生任何新感知
         'ui'      小游戏 / 监控 / 破坏选舱 / 管道选点 —— **视觉归零，听觉保留**
         'online'  正常
       口径：它只回答「此刻能不能**看见**」，不回答「听见了什么」，也不持有任何分数。
       禁止写成第二个 sus：三态是闸门，不是权重。 */
    function attention(a){
      if(!a)return 'suspend';
      if(!a.alive||a.downed||a.detained)return 'suspend';
      if(!G||G.over||G.meet)return 'suspend';
      /* 玩家侧的全屏遮罩类交互 */
      if(a===G.me&&(G.camView||G.inspect||G.sabPick||G.pipePick))return 'ui';
      /* 站桩动作（B 批会换成小游戏，状态口径不变） */
      if(a.doing>0)return 'ui';
      return 'online';
    }
    /* 能不能"看见"（R20.4：濒死被拖动期间仍有视野）。
       attention 是"注意力是否在线"，濒死一律 suspend —— 那套判据服务的是
       "他此刻有没有在盯人 / 做动作"，不能直接拿来当感知开关。玩家濒死时
       迷雾照常按 visibleAt 算，看得见周围；AI 被拖走却什么都不记，
       就是 R20.2 说的性能差异。这里单开一条：被拖的濒死者仍可观察。 */
    function canObserve(a){
      if(a&&a.downed&&a.draggedBy!=null)return true;
      return attention(a)==='online';
    }
    /* ---- 唯一视野判据（2026-11-06 用户裁定）----
       玩家 visibleAt 与 AI aiCanSee 必须走同一套规则，不再有"AI 暗处 8 格 /
       从舱外看进亮房 / 全亮时无视朝向"这些玩家没有的视力。
       规则顺序与玩家完全一致：
         ① 同亮舱整间 / 同亮走廊整条 → 可见（不看距离、不看朝向）
         ② 亮舱看相连走廊 → 可见，但要 LOS
         ③ 近身圆（人类 2.3 / 异形 3.5）→ 可见，要 LOS
         ④ 手电锥：7 格、60°（半角 30°）→ 可见，要 LOS
       同一个函数同时服务玩家与 AI；AI 只是把"鼠标朝向"换成自己的
       目标 / 路径 / 动作朝向（agentAimAng）。谁也不能比谁多看一眼。 */
    function observerVisionAt(ox,oy,alien,aimAng,x,y){
      const r=roomAt(ox,oy);
      const oz=litZoneAt(ox,oy);
      if(oz){
        const tz=litZoneAt(x,y);
        /* 2026-11-18 用户裁定：亮区"整间可见"必须受**玩家视口**约束。
           玩家屏幕只有 21 格宽（VIEW_TILES）、纵向约 13 格；42×16 的会议室
           隔着半间的人玩家根本看不见（实机截图确认），AI 也不能看 ——
           否则又回到"AI 和玩家玩的不是同一个游戏"。
           用矩形而不是圆：矩形正好贴合屏幕，玩家的屏幕四角不会无故变黑。 */
        const inView=Math.abs(x-ox)<=SGT.litViewHalfW&&Math.abs(y-oy)<=SGT.litViewHalfH;
        if(tz===oz)return inView;
        if(oz[0]==='r'&&tz&&tz[0]==='c'&&
          corrJoinsRoom(r,M.corridors[+tz.slice(2)])&&inView&&
          losNow(ox,oy,x,y))return true;
      }
      const d=Math.hypot(x-ox,y-oy);
      if(d<=(alien?ALIEN_DARK_R:HUMAN_DARK_R)&&losNow(ox,oy,x,y))return true;
      if(d>HUMAN_LIGHT_R)return false;
      if(!losNow(ox,oy,x,y))return false;
      const ang=Math.atan2(y-oy,x-ox);
      let dd=Math.abs(ang-(aimAng||0)); if(dd>Math.PI)dd=2*Math.PI-dd;
      return dd<=Math.PI/6;
    }
    /* AI 的"手电朝向"：动作 > 当前目标 > 下一段路径 > 移动方向 > 上一次朝向。
       玩家的朝向是鼠标，AI 没有鼠标；这是唯一允许两侧不同的输入，
       判定规则本身仍然完全一致。 */
    /* 红光的独立可见判定（2026-11-21 用户裁定）：
       近身圆（人类 2.3 / 异形 3.5）+ 手电锥（HUMAN_LIGHT_R 格、±30°），
       两者都要 LOS，**不看"亮房整间"**。 */
    function redSpotVisible(w,x,y){
      if(!w)return false;
      const d=Math.hypot(w.x-x,w.y-y);
      if(d<=HUMAN_DARK_R&&losNow(w.x,w.y,x,y))return true;
      if(d>HUMAN_LIGHT_R)return false;
      if(!losNow(w.x,w.y,x,y))return false;
      const ang=Math.atan2(y-w.y,x-w.x);
      let dd=Math.abs(ang-agentAimAng(w));
      if(dd>Math.PI)dd=2*Math.PI-dd;
      return dd<=Math.PI/6;
    }
    function agentAimAng(a){
      if(!a)return 0;
      if(a===G.me&&!G.simMode&&!G.spectMode&&G.aimX!=null)
        return Math.atan2(G.aimY-a.y,G.aimX-a.x);
      if(a.act&&Number.isFinite(a.act.ang))return a.act.ang;
      if(a.target&&a.target.alive){
        /* 朝向只指"我知道的那格"：有快照用快照，无快照（夹具直写 target）退回实时坐标 */
        const tp=a._tgtPos||a.target;
        return Math.atan2(tp.y-a.y,tp.x-a.x);
      }
      if(a.path&&a.path.length){
        const p=a.path[0];
        return Math.atan2(p[1]-a.y,p[0]-a.x);
      }
      if(a._aimAng!=null)return a._aimAng;
      return 0;
    }
    function aiCanSee(a,x,y,_maxD){
      if(!a)return false;
      /* maxD 只保留为调用方"我至少关心这么远"的历史参数，不再扩视野；
         AI 能不能看见只由 observerVisionAt 决定。 */
      return observerVisionAt(a.x,a.y,a.alien,agentAimAng(a),x,y);
    }
    function aiHear(kind,x,y,rad,extra){
      if(!G||G.over||G.meet)return;
      extra=extra||{};
      /* 2026-11-21 用户裁定：异形专属行为（刀/管道/破坏/停摆机器人）声音半径 −50%；
         枪声 / 喊叫 / 门 / 电闸等双方都会发出的声音不折。 */
      const alienOnly=(kind==='knife'||kind==='pipe'||kind==='sabotage'||kind==='bot');
      if(alienOnly&&SKSanity.SOUND&&SKSanity.SOUND.alienActMul)
        rad=rad*SKSanity.SOUND.alienActMul;
      for(const a of G.agents){
        if(!a.alive||a.downed||a.detained)continue;
        if(extra.actor===a)continue;
        const d=Math.hypot(a.x-x,a.y-y);
        if(d>rad)continue;
        const los=losNow(a.x,a.y,x,y);
        const conf=Math.max(0.12,1-d/rad)*(los?1:0.72);
        const vid=extra.victim==null?null:
          (typeof extra.victim==='object'?extra.victim.i:extra.victim);
        const ev={kind:'heard_'+kind,x,y,room:roomIdAt(x,y),
          subj:extra.subj!=null?extra.subj:(kind==='shot'?SKT2AI.soundSubject(a,x,y):null),
          victim:vid,conf:+conf.toFixed(2),src:'sound'};
        evPush(a,ev);
        const w=EV_W['heard_'+kind];
        if(w&&ev.subj!=null)susAdd(a,ev.subj,Math.min(SKSanity.HEARD.cap,w*80*conf),'heard_'+kind,ev);
      }
    }
    function envNotice(kind,x,y,conf){
      if(!G||G.over)return;
      for(const a of G.agents){
        if(!a.alive||a.downed||a.detained)continue;
        evPush(a,{kind:'env_'+kind,x,y,room:roomIdAt(x,y),
          conf:conf==null?0.5:conf,src:'env'});
      }
    }
    /* 视觉目击：保留旧的 suspect 契约，同时写入证据与嫌疑分。
       异形不作为目击者写入，避免借证人表反推队友身份。 */
    /* 2026-11-06 用户裁定：看见“任务没做完就跑开”要留下身份线索。
       2026-11-21 用户第三批裁定：中断维修与中断任务同罚（−25），fake 暴露 −25。
       伪任务（_doing='fake'）只有异形会做：人类 AI 提高怀疑，异形 AI 直接确认队友；
       真任务/维修中途离开（被威胁/主动放弃）只给人类 AI 一个 ≤25 的扣分，
       不写 known、不认队友。 */
    function noticeTaskAbandon(actor,kind){
      if(!G||G.over||G.meet||!actor)return;
      const fake=kind==='fake';
      /* 2026-11-21 用户裁定：中断维修（fix）与中断任务同罚（−25）；
         假维修/假任务的暴露广播沿用行为侧标签（近距离看穿才记负分）。 */
      const isFix=kind==='fix';
      const evKind=fake?'saw_fake_task':(isFix?'saw_fix_abandon':'saw_task_abandon');
      const WIT=SKSanity.WITNESS||{};
      const wgt=fake?(WIT.fakeWork!=null?WIT.fakeWork:EV_W.saw_fake_task)
                    :(isFix?(WIT.fixAbandon!=null?WIT.fixAbandon:WIT.taskAbandon)
                    :(WIT.taskAbandon!=null?WIT.taskAbandon:EV_W.saw_task_abandon));
      for(const w of G.agents){
        if(w===actor||!w.alive||w.downed||w.detained)continue;
        if(attention(w)!=='online')continue;
        const R=Math.max(6,HUMAN_LIGHT_R,sightRangeAt(w.x,w.y));
        if(Math.hypot(w.x-actor.x,w.y-actor.y)>R)continue;
        if(!aiCanSee(w,actor.x,actor.y,R))continue;
        if(w.alien){
          if(fake)markMate(w,actor,'saw_fake_task');
          continue;
        }
        if(w.mind&&w.mind.known&&w.mind.known[actor.i])continue;
        const ev={kind:evKind,x:actor.x,y:actor.y,room:roomIdAt(actor.x,actor.y),
          subj:actor.i,conf:fake?0.8:0.45,src:'sight'};
        evPush(w,ev);
        /* 2026-11-21 修换算：wgt 已是分（WITNESS.fakeWork/taskAbandon = −25），
           旧代码再 ×80 变成 −2000/次（实测 −2400/局），全场 T 崩盘。 */
        susAdd(w,actor.i,Math.abs(wgt),evKind,ev);
        if(fake)w.suspect=actor.i;
      }
    }
    function noticeAction(actor,x,y,rad,kind,victim){
      if(!G||!actor)return;
      /* 2026-11-21 用户裁定：破坏不是"身份级证据" ——
         目击者看到的是"机器突然坏了"，不知道是谁动的手（除非舱里只有他一个人）。
         所以 sabotage 从确证名单里摘出来，单独走「全舱怀疑」。 */
      const sabAct=!!actor.alien&&kind==='sabotage';
      const alienAct=!!actor.alien&&(kind==='knife'||kind==='pipe'||kind==='bot');
      /* 电闸的两种操作语义完全不同（2026-11-01 用户裁定）：
         拉闸断电 → **身份级证据**，人类看见就锁死"他是异形"；
         合闸复电 → **不确证人类**（异形也会合闸伪装），只加正向信任 cred。
         两者都靠 G.lightState 判定（pullBreaker 已先更新状态再广播）。 */
      const breakerOff=kind==='breaker'&&G.lightState===2;
      const breakerOn=kind==='breaker'&&G.lightState!==2;
      /* 2026-11-21 用户第三批裁定：目击分值走 WITNESS 表（单位=分）；
         拉闸从确证名单摘除（−80 强疑点），红光顶上确证位（−999）。 */
      const WIT=SKSanity.WITNESS||{};
      /* 拉闸（lightState===2）→ WIT.breakerPull −80；合闸在本函数不记负分
         （credBroadcast('breakerOn') 已 +80，两处各管一半） */
      const wt=(kind==='breaker'&&breakerOff)?(WIT.breakerPull!=null?WIT.breakerPull:0.2)
        :('saw_'+kind==='saw_bot')?(WIT.bot!=null?WIT.bot:0.2)
        :(('saw_'+kind==='saw_red')?(WIT.red!=null?WIT.red:0.2)
        :(('saw_'+kind==='saw_detain')?(WIT.detain!=null?WIT.detain:0.2)
        :(kind==='breaker'&&breakerOn)?0
        :(EV_W['saw_'+kind]||0.2)));
      for(const w of G.agents){
        if(w===actor||!w.alive||w.downed||w.detained)continue;
        if(w.alien)continue;
        /* A 批（2026-11-05）：正在做小游戏的人视觉被 UI 遮住，不写任何 saw_* 目击。
           这是「异形可以从背后接近做任务的人」的唯一实现点，别在别处再放一条旁路。 */
        if(attention(w)!=='online'){
          if(G.simMode&&G.simStats)G.simStats.uiWitnessSkip=(G.simStats.uiWitnessSkip||0)+1;
          continue;
        }
        const dw=Math.hypot(w.x-x,w.y-y);
        /* 2026-11-06 用户裁定：人类 AI 的目击范围 = **它自己此刻的真实可见视野**，
           与玩家 visibleAt 共用 observerVisionAt（亮区整片 / 近身圆 / 7 格手电锥 / LOS）。
           这里的 wr 只是"至少关心这么远"的预筛上界；能不能看见由 aiCanSee 决定。 */
        const wr=Math.max(rad,HUMAN_LIGHT_R,sightRangeAt(w.x,w.y));
        if(dw>wr)continue;
        if(!aiCanSee(w,x,y,wr))continue;
        /* 2026-11-21 用户裁定「抓现行率大幅度上升」：视野 + 屏幕内（aiCanSee 通过）
           即写确证 —— 旧的 4.5 格贴脸线作废；隔墙/背光本来就进不了这层。
           2026-11-22 诊断旋钮 CONFIRM.useDist=true 时恢复 11-19 的 4.5 格分级。 */
        const CF=SKSanity.CONFIRM||{};
        const near=CF.useDist?(dw<=(CF.nearR||4.5)):true;
        const ev={kind:'saw_'+kind,x,y,room:roomIdAt(x,y),subj:actor.i,
          victim:victim?victim.i:null,conf:near?0.95:0.6,src:'sight'};
        if(!near)ev.far=1;
        /* 处决：只读该目击者自己的 known，不读真值 */
        const justified=kind==='shot'&&victim&&w.mind.known&&w.mind.known[victim.i];
        if(justified)ev.justified=1;
        evPush(w,ev);
        if(kind==='shot'&&victim){
          /* 2026-11-21 用户裁定：目击开枪 → 恐慌情绪 E（听到枪声不算，只走 aiHear 注意力）；
             打死异形 +60 / 打死人类 −30（目击者按自己的 known 结算，不读真实阵营） */
          emoAdd(w,actor.i,SKSanity.EMOTE.panicShot,'panic_shot');
          SKT2AI.shotCred(w,actor,victim).forEach(c=>credAdd(w,actor.i,c.w,c.reason));
        }
        if(!justified&&!breakerOn){
          /* 2026-11-21 用户裁定「混淆系统」：目击记分也可能认错人 ——
             同舱 ≥2 人时按 15%+5%/人 的概率把目标换成舱内另一名成员。
             证明链（known）与嫌疑分用同一个混淆结果，避免"分数记错人、确证记对人"。 */
          const misS=misIdPick(w,actor.i,x,y,Math.max(dw+2,6));
          const sidx=misS?misS.i:actor.i;
          susAdd(w,sidx,wt*(near?1:(SKSanity.CONFIRM.farSusMul||1)),'saw_'+kind,
            Object.assign({},ev,{subj:sidx}));
          if(misS)misIdBump(misS,actor);
          if(alienAct||breakerOff||kind==='shot'||kind==='detain')w.suspect=sidx;
        }
        /* 异形专属行为（出刀 / 钻管道 / 破坏设备 / 停摆机器人 / **拉闸断电**）
           是身份级证据：**近距离**看见就等于确证，不再只是加一点嫌疑分。
           开枪、拘留、合闸人类也会做，不算确证。 */
        /* 2026-11-21 用户裁定：拉闸降为 −80 强疑点，不再写 known；
           硬确证名单只剩异形专属动作（出刀/钻管道/破坏/红光）。 */
        if(sabAct&&near&&!w.alien){
          /* 2026-11-21 用户裁定：破坏发生在"进房间之后"，目击者只看到机器坏了，
             **不可能知道是谁动的手**（哪怕当时舱里只有一个人 —— 也可能是别人刚走）。
             所以破坏一律**不确证任何人**，只给"当时在该舱的全体"记小额嫌疑，
             真凶混在人群里；他要想不被怀疑，就得挑没人的时候（那时也没人看见）。
             这条让 saw_sabotage 从 known 里彻底消失（原本 ~1.0 次/局）。 */
          const rid2=roomIdAt(x,y);
          const allIn=G.agents.filter(h=>h&&h!==w&&h.alive&&!h.downed&&!h.detained&&
            roomIdAt(h.x,h.y)===rid2);
          for(const h of allIn){
            susAdd(w,h.i,Math.abs(SKSanity.MAPPING.roomSus),'saw_sabotage_room',ev);
          }
          if(G.simStats)G.simStats.sabNoConfirm=(G.simStats.sabNoConfirm||0)+1;
        }else if(alienAct&&near&&!w.alien){
          /* 目击认错人（用户 2026-11-07 裁定）：只偏移 known 指向的人，
             已经落下的 sus 不动 —— 「我确信是 X」与「Y 当时也让我不舒服」可以同时存在。 */
          const mis=misIdPick(w,actor.i,x,y,Math.max(dw+2,6));
          const kidx=mis?mis.i:actor.i;
          const kobj=mis||actor;
          w.mind.known[kidx]={t:ev.t,kind:'saw_'+kind,room:ev.room,conf:0.95};
          trustCert(w,kidx,true);   /* 一切分数化：确证 = T −999 */
          trustMirror(w,kidx);
          w.mind.sus[kidx]=1;
          knownBump('saw_'+kind, !!kobj.alien);
          if(mis)misIdBump(mis,actor);
          w.mind.susNight=w.mind.susNight||{};
          w.mind.susNight[kidx]=G.night;
          w.mind.why[kidx]=(w.mind.why[kidx]||[]).concat([{
            w:1,reason:'确证异形',kind:'saw_'+kind,night:G.night,t:ev.t,x,y,room:ev.room}]).slice(-8);
          /* 硬覆盖：亲眼看见的事实盖掉所有统计性印象（删 almost.friend、清 cred） */
          knownOverride(w,kidx);
        }else if((alienAct||breakerOff)&&!near){
          if(G&&G.simStats)G.simStats.farSight=(G.simStats.farSight||0)+1;
        }
      }
      /* 人类看见合闸：**不确证**他是人类（异形也会合闸伪装），只加正向信任。
         cred 的真实广播在 pullBreaker 的 credBroadcast（按目击半径给人类）——
         这里只负责"不给合闸记嫌疑"，避免和拉闸混成同一条权重。 */
      /* 异形队友识别：只根据观察到的异形专属行为推断，不读任何队友表。
         断电拉闸（状态变为全黑）也算；人类合闸、开枪、拖尸不算。 */
      if(alienAct||breakerOff){
        for(const w of G.agents){
          if(w===actor||!w.alien||!w.alive||w.downed||w.detained)continue;
          /* 2026-11-18：删掉 `hypot>rad` 的固定格数截断 —— 队友识别只看"他此刻看得见吗"
             （R5.3 同一条判据）。原来 6 格外即使在亮房整间可见也认不出队友，
             而 5 格外背光站着反而算"看见了"。 */
          if(!aiCanSee(w,x,y))continue;
          markMate(w,actor,kind);
        }
      }
      /* 看见有人合闸（breakerOn）：2026-11-21 两轴合成收口 ——
         这条信息由 credBroadcast('breakerOn') 统一广播，人类与异形目击者
         记同一方向的 T 加分（"他合了闸 = 更像船员"），异形的杀伤优先度
         在读出端从 T 正端导出（见挑目标评分的 hi 项）。不再单设 humanT 第三本账。 */
      /* 异形自己知道谁在视线里看见了它；这是现场感知，不是读取对方内心 */
      if(actor.alien){
        if(!actor.mind)mindReset(actor);
        for(const w of G.agents){
          if(w===actor||w.alien||!w.alive||w.downed)continue;
          if(!aiCanSee(actor,x,y)||!aiCanSee(w,x,y))continue;
          actor.mind.seenBy[w.i]={t:evNow(),conf:0.9};
        }
      }
    }
    function witnessAlienAction(actor,x,y,rad,kind,victim){
      if(!actor||!actor.alien||!G)return;
      noticeAction(actor,x,y,rad,kind||'alien',victim);
    }
    /* ---- 保安拘留（2026-11-01）：公开可见的抓捕，进记忆但**绝不确证** ----
       两个必须守住的边界：
       1) 不复用 witnessAlienAction —— 它第一行 `if(!actor.alien)return` 会拦掉人类，
          而 pendingCrime 的来源包含人类开枪（fireShot 无阵营过滤），被抓的
          不一定是异形；
       2) 只走嫌疑分（EV_W.saw_detain = 0.6），**不写 mind.known** ——
          README 的硬规则：开枪 / 拖尸 / 拘留这些人类也会做的事只能加嫌疑。
          顺带它也天然不泄露身份：拘留是公开行为，不是阵营查询。
       同一夜对同一个人只记一次（mind.detainSeen），处理「压制」与「押送到位」两次广播。 */
    function witnessDetain(actor,x,y,rad){
      if(!G||!actor)return 0;
      const wt=(SKSanity.WITNESS&&SKSanity.WITNESS.detain!=null)?SKSanity.WITNESS.detain:(EV_W.saw_detain||0.6);
      const R=rad==null?10:rad;
      let n=0;
      for(const w of G.agents){
        if(w===actor||!w.alive||w.downed||w.detained)continue;
        if(attention(w)!=='online')continue;
        if(Math.hypot(w.x-x,w.y-y)>R)continue;
        if(!aiCanSee(w,x,y,R))continue;
        if(!w.mind)mindReset(w);
        const seen=w.mind.detainSeen||(w.mind.detainSeen={});
        if(seen[actor.i]!=null)continue;
        seen[actor.i]=evNow();
        const ev={kind:'saw_detain',x:x,y:y,room:roomIdAt(x,y),
          subj:actor.i,conf:0.9,src:'sight'};
        evPush(w,ev);
        n++;
        /* 异形也看、也记（用来判断局势），但不给自己加嫌疑 */
        if(!w.alien){
          susAdd(w,actor.i,wt,'saw_detain',ev);
          w.suspect=actor.i;
        }
      }
      if(n&&G&&G.simStats)G.simStats.detainWitness=(G.simStats.detainWitness||0)+n;
      return n;
    }
    function isMate(a,i){
      return !!(a&&a.alien&&a.mates&&a.mates[i]);
    }
    /* 「玩家认出的异形队友」单一判据（2026-11-22）：玩家是异形 + 对方是异形 +
       玩家已把对方记进私有 mates（trio 开局互认 / 局中 markMate 认出）。
       地图头顶名牌（◆同族）与投票名单共用这一条，两处不再各写一套 —— 红线 15。
       mates 只存在于异形的私有表：人类/旁观玩家为空 ⇒ 不会给自己人误标。 */
    function isMyMate(a){
      return !!(G&&G.me&&G.me.alien&&a&&a.alien&&G.me.mates&&G.me.mates[a.i]);
    }
    /* 「这人像人类」（2026-11-21 并轴）：不再单设 mind.humanT 第三本账。
       异形目击正经行为与人类走同一个 T 加分（credBroadcast 已统一），
       读出端直接取 T 正端视图（0~1）——「越像船员越优先处理」。
       不是身份结论：绝不写 mates / known，也不会让人被"排除嫌疑"。 */
    function humanishOf(a,i){
      return Math.max(0,SKT2AI.trustScore(a,i));
    }
    /* 确证写入计数（只统计；按证据类型拆分，用来回答「哪条通道真的在产出确证」） */
    /* ---- 目击认错人（2026-11-07 用户裁定）----
       「确证加 20% 偏移，仅限目击范围，只在看得见的人里认错。」
       候选池严格由**目击者此刻的可见性**决定：排除自己与真正的行为人，
       距离现场 ≤ sceneR，且 aiCanSee 通过。池子空 → 返回 null（看不见的人不会被认错）。
       不读阵营表、不读别人记忆，纯可见性采样。 */
    function misIdCloudRate(tiers,lo,hi,inCount,M,mul){
      const k=Math.max(0,inCount-(M.minPeople||2));
      const conc=1+k*(M.cloudConc!=null?M.cloudConc:0.6);
      const u=Math.pow(Math.random(),1/conc);
      const raw=tiers[Math.min(tiers.length-1,Math.floor(u*tiers.length))];
      const m=mul||1;
      return Math.min(1,Math.max(lo*m,Math.min(hi*m,raw*m)));
    }
    function misIdCloseMul(inRoom,w,realIdx,ex,ey,M){
      const closeR=M.closeR!=null?M.closeR:1.5;
      const actor=G.agents[realIdx];
      const ax=actor?actor.x:ex, ay=actor?actor.y:ey;
      if(Math.hypot(w.x-ax,w.y-ay)<=closeR)return M.closeMul!=null?M.closeMul:2.0;
      for(const o of inRoom){
        if(o.i===realIdx)continue;
        if(Math.hypot(o.x-ax,o.y-ay)<=closeR)return M.closeMul!=null?M.closeMul:2.0;
      }
      return 1.0;
    }
    function misIdPick(w,realIdx,ex,ey,sceneR){
      /* 2026-11-21 用户裁定「混淆系统」：
         同一舱室 ≥minPeople(2) 人时，base(15%) + 每人 perExtra(5%) 的认错概率；
         误认对象**仅限本舱室的所有成员之一**（排除目击者自己与真凶），
         不再按 6 格半径任意挑人。 */
      const M=SKSanity.MISID||{};
      if(!G||!w||!w.mind)return null;
      const rid=roomIdAt(ex,ey);
      const inRoom=[];
      for(const o of G.agents){
        if(!o||!o.alive||o.downed||o.detained)continue;
        if(roomIdAt(o.x,o.y)!==rid)continue;
        inRoom.push(o);
      }
      if(inRoom.length<Math.max(2,M.minPeople||2))return null;
      /* 2026-11-22「概率云」：每次目击从档位云抽样一次错误率，而非线性定值。
         base≥1 → 强制认错（A/B）；base≤0 → 关闭（A/B，含门禁的 -1）；
         否则走云：conc=1+k*cloudConc（k=超出 minPeople 的人数），
         抽样 u^(1/conc) 再映射到 tiers，人越多越集中在 cap 高档。 */
      const base=M.base!=null?M.base:0.15;
      let chance;
      if(base>=1)chance=1;
      else if(base<=0)chance=0;
      else{
        const tiers=(M.tiers&&M.tiers.length)?M.tiers:[0.05,0.10,0.15,0.20,0.25,0.30,0.35];
        const cap=M.cap!=null?M.cap:0.35;
        const mul=misIdCloseMul(inRoom,w,realIdx,ex,ey,M);
        chance=misIdCloudRate(tiers,0,cap,inRoom.length,M,mul);
      }
      if(Math.random()>=chance)return null;
      const cand=inRoom.filter(o=>o!==w&&o.i!==realIdx);
      if(!cand.length)return null;
      return cand[Math.floor(Math.random()*cand.length)];
    }
    /* 2026-11-22「错误率扩散到合法行动」：credBroadcast 覆盖的所有正经行为
       （做任务/修闸/拖人/拿补给/救人/合闸…）目击时也可能把功劳记错人。
       概率云只在 MISID.action 的 lo~hi（默认 10%~20%）之间浮动，与确证档分开。
       候选池规则与 misIdPick 一致：仅限同舱、排除目击者本人与真正行为者。
       门禁兼容：action.on=false 或 MISID.base<=0 时整体关闭。 */
    function actionMisIdPick(w,realIdx,ex,ey){
      const M=SKSanity.MISID||{}, A=M.action||{};
      if(A.on===false)return null;
      if((M.base!=null?M.base:0.15)<=0)return null;
      if(!G||!w||!w.mind)return null;
      const rid=roomIdAt(ex,ey);
      const inRoom=[];
      for(const o of G.agents){
        if(!o||!o.alive||o.downed||o.detained)continue;
        if(roomIdAt(o.x,o.y)!==rid)continue;
        inRoom.push(o);
      }
      if(inRoom.length<Math.max(2,M.minPeople||2))return null;
      const tiers=(A.tiers&&A.tiers.length)?A.tiers:[0.10,0.12,0.14,0.16,0.18,0.20];
      const lo=A.lo!=null?A.lo:0.10, hi=A.hi!=null?A.hi:0.20;
      const mul=misIdCloseMul(inRoom,w,realIdx,ex,ey,M);
      const chance=misIdCloudRate(tiers,lo,hi,inRoom.length,{minPeople:M.minPeople,cloudConc:A.cloudConc},mul);
      if(Math.random()>=chance)return null;
      const cand=inRoom.filter(o=>o!==w&&o.i!==realIdx);
      if(!cand.length)return null;
      return cand[Math.floor(Math.random()*cand.length)];
    }
    function misIdBump(wrong,real){
      if(!G||!G.simStats)return;
      G.simStats.misIdWrites=(G.simStats.misIdWrites||0)+1;
      if(wrong&&wrong.alien)G.simStats.misIdToAlien=(G.simStats.misIdToAlien||0)+1;
      else G.simStats.misIdToHuman=(G.simStats.misIdToHuman||0)+1;
      if(real&&!real.alien)G.simStats.misIdRealHuman=(G.simStats.misIdRealHuman||0)+1;
    }
    function knownBump(kind,targetAlien){
      if(!G||!G.simStats)return;
      G.simStats.knownWrites=(G.simStats.knownWrites||0)+1;
      /* 审计口径（2026-11-06）：确证到底压在真异形身上，还是误伤了人类。
         唯一可能误写人类的入口是「人类拉闸断电被近距离看见」——它和异形拉闸
         在目击者眼里本来就不可区分；这里只统计，不改判定。 */
      if(targetAlien)G.simStats.knownWritesAlien=(G.simStats.knownWritesAlien||0)+1;
      else G.simStats.knownWritesHuman=(G.simStats.knownWritesHuman||0)+1;
      const by=G.simStats.knownBy||(G.simStats.knownBy={});
      by[kind]=(by[kind]||0)+1;
    }
    function markMate(observer,actor,kind){
      if(!observer||!actor||observer===actor||!observer.alien)return;
      if(!observer.mates)observer.mates={};
      observer.mates[actor.i]={t:evNow(),kind:kind||'alien'};
    }
    function bodyWound(b){
      if(!b)return '未知';
      if(b.alive&&b.downed)
        return b.woundCause==='shot'?'枪伤 · 仍在渗血':
          (b.woundCause==='knife'?'刀伤 · 仍在渗血':'重伤 · 仍在渗血');
      if(!b.alive)return causeName(b.deathCause);
      return '无伤';
    }
    /* 搜尸：查看取证不自动拿；手动取物走 takeBodyLoot；AI 仍自动取。 */
    function takeBodyLoot(b){
      const me=G&&G.me;
      if(!me||!b||G.over||G.meet)return;
      if(!me.alive||me.downed||me.detained){toast('你现在不能拿取物资');return;}
      const got=lootBody(me,b),bp=bodyPos(b);
      logEvent('loot',{actor:me.i,victim:b.i,room:bp?roomIdAt(bp[0],bp[1]):null,bullet:got.bullet,medkit:got.medkit,qual:got.qual});toast(lootText(got,b));
      if(G.inspect&&G.inspect.agent===b)openBodyCard(b);
    }
    /* AI 判断值不值得为物资停下来搜一次（只在真正的尸体上摸） */
    function aiWantsLoot(a,b){
      if(!a||!b)return false;
      if(a.alien&&isMate(a,b.i))return false;
      if(b.alive&&!b.downed)return false;
      if((a.bullet|0)<1&&(b.bullet|0)>0)return true;
      if((a.medkit|0)<1&&(b.medkit|0)>0)return true;
      if((a.qual|0)<2&&((b.qual|0)>0||(b.qualPending|0)>0))return true;
      return false;
    }
    function bodyInfo(b){
      if(!b)return null;
      const bp=bodyPos(b);
      const t=b.alive?b.downAt:b.deathAt;
      return {i:b.i,name:b.name,alive:b.alive,downed:b.downed,
        wound:bodyWound(b),cause:b.alive?(b.woundCause||null):(b.deathCause||null),
        room:b.alive?(b.downRoom||roomIdAt(b.x,b.y)):
          (b.deathRoom||roomIdAt(b.x,b.y)),
        t:t==null?null:+Number(t).toFixed(1),moved:!!b.bodyMoved,
        searched:!!b.searched,draggedBy:b.draggedBy==null?null:b.draggedBy,
        pos:bp?[+bp[0].toFixed(2),+bp[1].toFixed(2)]:null};
    }
    /* 尸体观察：只有状态变化才记一条，避免每 0.5 秒刷屏 */
    function observeBody(a,v){
      if(!a||!v||!a.mind)return;
      const bi=bodyInfo(v); if(!bi)return;
      /* 记住“这里有自己缺的物资”的尸体/倒地伤员：即使离开视野，30 秒内也会回来收 */
      if(bodyHasLoot(v)&&aiWantsLoot(a,v)){
        const bp=bodyPos(v);
        a._lootMem=a._lootMem||{};
        a._lootMem[v.i]={t:evNow(),x:bp?bp[0]:v.x,y:bp?bp[1]:v.y,room:bi.room};
      }
      const sig=[bi.alive,bi.downed,bi.wound,bi.moved,bi.searched,bi.room].join('|');
      if(a.mind.lastBody&&a.mind.lastBody.i===v.i&&a.mind.lastBody.sig===sig)return;
      a.mind.lastBody={i:v.i,sig:sig};
      const ev={kind:'saw_body',x:bi.pos?bi.pos[0]:0,y:bi.pos?bi.pos[1]:0,
        room:bi.room,subj:null,victim:v.i,conf:0.9,src:'sight',body:bi};
      evPush(a,ev);
      if(bi.moved)evPush(a,Object.assign({},ev,{kind:'saw_body_moved'}));
      a.mind.alert=Math.min(1,a.mind.alert+0.45);
      /* 关联最近 8 秒在同一房间见过的人：只能说明“他在附近”，不能定罪 */
      for(const e of a.mind.mem){
        if(e===ev||e.night!==G.night||e.kind!=='saw_agent'||e.subj==null)continue;
        /* 2026-11-21 修两处口径缺陷（用户质疑「靠近尸体扣分」）：
           ① 受害者本人不算嫌疑人（他 8 秒前还活着，当然在同房间）；
           ② 加距离判据：只有**尸体 5 格内**出现过的人才算"最后在现场附近"，
              旧口径只判同房间 + 8 秒，房间对角 20 格做任务的人也被记一笔。 */
        if(e.subj===v.i)continue;
        if(e.room!==bi.room)continue;
        if(Math.abs(e.t-ev.t)>SKSanity.ALIBI.core)continue;
        if(e.x!=null&&e.y!=null&&bi.pos&&
          Math.hypot(e.x-bi.pos[0],e.y-bi.pos[1])>5)continue;
        /* 同一目击者对同一目标的近尸嫌疑每夜只记一次 */
        if(!((a.mind.why&&a.mind.why[e.subj]||[]).some(x=>x.reason==='near_body'&&x.night===G.night)))
          susAdd(a,e.subj,SKSanity.MAPPING.nearBody,'near_body',e);
      }
    }

    /* ---------------- 主循环 ---------------- */
    let last=0, rafId=0, DEAD=false;
    /* 帧率上限 60fps（2026-11-15 用户裁定，依据 docs/ASSET_GOVERNANCE.md §14.4）：
       高刷屏原按刷新率满速重绘（本机 165Hz → 每帧预算仅 6.06ms），DEV 开关即超预算掉帧。
       累积器式限流（acc += FRAME_MS）保证长期平均 60fps，不因刷新率抖动；落后过多则重置防连发。 */
    const FRAME_MS=1000/60; let acc=0;
    /* ---------------- 帧率仪表（2026-11-15，用户要求实时帧率） ----------------
       只统计**真正画出来**的帧：loop 里被 60fps 限流跳过的帧不计入 fps，
       所以读到的数字就是肉眼看到的帧率。
       绘 = draw() 自身耗时（JS 侧）；间隔 = 相邻两帧的实际间隔。
       间隔明显大于「绘」→ 瓶颈在合成/GPU/浏览器，不在 JS；两者接近 → 主线程真忙。
       主线程 % = 绘 / 间隔，约等于这个页面吃掉单核的比例（与任务管理器同口径）。 */
    const FPS={on:!TEST,el:null,w0:0,n:0,paint:0,worst:0,lost:0,lastTs:0,hzN:0,hz0:0,hz:0};
    try{ if(!TEST&&localStorage.getItem('sk_fps')==='0')FPS.on=false; }catch(_){}
    function fpsHud(){
      if(FPS.el)return FPS.el;
      /* 放左下角、控制条上方：顶部是 DEV 卡片、右上是小地图，这里不挡读数。
         z-index 必须高于 #v3-root(9999)，但要低于回放(10005)与设置(10010)，
         否则会被游戏根容器盖住、或者反过来盖住设置面板。 */
      const d=document.createElement('div'); d.id='fps-hud';
      d.style.cssText='position:fixed;left:10px;bottom:58px;z-index:10004;pointer-events:none;'+
        'font:600 12px/1.5 ui-monospace,Consolas,monospace;letter-spacing:.2px;color:#BFE9FF;'+
        'background:rgba(6,10,16,.76);border:1px solid #2A3B4E;border-radius:6px;padding:4px 10px;'+
        'white-space:nowrap;text-shadow:0 1px 2px #000';
      (document.body||document.documentElement).appendChild(d);
      return (FPS.el=d);
    }
    function fpsToggle(){
      FPS.on=!FPS.on;
      try{ localStorage.setItem('sk_fps',FPS.on?'1':'0'); }catch(_){}
      const e=fpsHud(); e.style.display=FPS.on?'block':'none';
      FPS.w0=0;FPS.n=0;FPS.paint=0;FPS.worst=0;FPS.lost=0;FPS.lastTs=0;
      toast(FPS.on?'帧率仪表：开 · 按 F8 关闭':'帧率仪表：关 · 按 F8 开启');
    }
    /* rAF 频率 = 屏幕当前刷新率（限流只少画，不影响 rAF 频率），用来判「每帧预算」 */
    function fpsRaf(ts){
      FPS.hzN++;
      if(!FPS.hz0)FPS.hz0=ts;
      else if(ts-FPS.hz0>=1000){ FPS.hz=Math.round(FPS.hzN*1000/(ts-FPS.hz0)); FPS.hzN=0; FPS.hz0=ts; }
    }
    function fpsTick(ts,paintMs){
      const e=fpsHud();
      if(!FPS.on){ e.style.display='none'; return; }
      e.style.display='block';
      const gap=FPS.lastTs?ts-FPS.lastTs:0; FPS.lastTs=ts;
      FPS.n++; FPS.paint+=paintMs;
      if(gap>FPS.worst)FPS.worst=gap;
      if(gap>FRAME_MS*1.5)FPS.lost++;
      if(!FPS.w0)FPS.w0=ts;
      const win=ts-FPS.w0;
      if(win<500)return;
      const fps=FPS.n*1000/win, paint=FPS.paint/Math.max(1,FPS.n), gapAvg=win/Math.max(1,FPS.n);
      const load=Math.round(paint/Math.max(0.01,gapAvg)*100);
      const col=fps>=55?'#7FE3A1':(fps>=35?'#F0C674':'#FF6B5E');
      const sep='<span style="color:#6E8299"> · </span>';
      e.innerHTML='<span style="font-size:16px;color:'+col+'">'+fps.toFixed(0)+'</span> FPS'+sep
        +'绘 '+paint.toFixed(1)+'ms'+sep
        +'间隔 '+gapAvg.toFixed(1)+'ms'+sep
        +'最差 '+Math.round(FPS.worst)+'ms'+sep
        +'掉 '+FPS.lost+sep
        +'屏 '+FPS.hz+'Hz'+sep
        +'主线程 '+load+'%';
      FPS.w0=ts;FPS.n=0;FPS.paint=0;FPS.worst=0;FPS.lost=0;
    }
    function loop(ts){
      if(DEAD)return;
      rafId=requestAnimationFrame(loop);
      if(FPS.on)fpsRaf(ts);
      if(!acc)acc=ts;
      if(ts<acc)return;
      acc+=FRAME_MS; if(ts-acc>FRAME_MS)acc=ts-FRAME_MS;
      const dt=Math.min(0.05,(ts-last)/1000||0); last=ts;
      if(!G.paused&&!G.over&&!G.meet&&!G.inspect) update(dt);
      const t0=performance.now();
      draw(G.paused?0:dt);
      if(FPS.on)fpsTick(ts,performance.now()-t0);
    }
    
    /* 被跟随恐慌感知：跟随判定 = 对方在本体 followRadius(5) 格内、且其移动朝向本体。
       连续积分（每秒 followE / followT，封顶 followCap），换目标即清零重来。 */
    function followSenseTick(dt){
      if(G.meet||G.over)return;
      const AX=SKSanity.AXIS, W=SKSanity.WITNESS;
      if(!W||!W.followE)return;
      for(const h of G.agents){
        if(!h||!h.alive||h.downed||!h.mind)continue;
        const F=h.mind._follow=(h.mind._follow||{});
        for(const o of G.agents){
          if(!o||o===h||!o.alive||o.downed||o.detained)continue;
          if(o.alien&&isMate(o,h.i))continue;
          const d=Math.hypot(o.x-h.x,o.y-h.y);
          const closing=(h.x-o.x)*(o._vx||0)+(h.y-o.y)*(o._vy||0)>0;
          const near=d<=W.followRadius&&closing;
          const rec=F[o.i];
          if(!near){ if(rec)F[o.i]=null; continue; }
          const acc=((rec&&rec.acc)||0)+dt;
          const crossed=(!rec||rec.slot==null)?0:(Math.floor(acc/2)>rec.slot?1:0);
          F[o.i]={acc:acc,t:evNow(),slot:Math.floor(acc/2)};
          if(acc<3)continue;                       /* 贴 3 秒以上才算"一直跟着"（100 局实测 1 秒口径过强） */
          const gE=Math.min(W.followCap,W.followE*dt);
          /* 2026-11-21 平衡修：「短期之内扣大量分数」落在**情绪 E**（恐慌），不扣 T。
             T 是证据账 —— 若"被靠近"也扣 T，先验只有 73 分时异形一晚上靠近人几次
             就会集体跌到 0 以下（准-确证异形线），100 局实测异形 0% 被逐光。
             E 参与 T+E 合成（敌对/投票/开枪都读），恐慌照样兑现。 */
          emoAdd(h,o.i,gE,'followed');
          /* why 依据每 2 秒记一条（只作发言依据，不扣分） */
          if(crossed){
            if(!h.mind.why)h.mind.why={};
            const arr=h.mind.why[o.i]||(h.mind.why[o.i]=[]);
            arr.push({kind:'followed',w:0,night:G.night,t:evNow(),
              x:o.x,y:o.y,room:roomIdAt(o.x,o.y),conf:0.5,src:'sight',subj:o.i});
            if(arr.length>8)arr.shift();
          }
        }
      }
    }
    function update(dt){
      /* 设计者纯净模式（2026-11-09）：世界不自己演化 —— 夜钟不走、AI 不动、不开会、
         不结算、不录回放帧；但设计者亲手按出来的东西照常结算
         （站桩 doing / tickActs、故障 dmgTick 倒计时、断电与门、小游戏）。 */
      const DZ=!!G.designMode;
      if(!DZ)roomOutTick(dt);
      if(!DZ)supplyCDTick(dt);
      doorTick(dt);
      if(!DZ)botTick(dt);
      /* 计时：正常对局交给 SKClock；批量模拟用 simT 推进，避免真实时间阻塞 */
      if(G.simMode){
        G.simT=Math.max(0,(G.simT==null?NIGHT:G.simT)-dt);
        G.t=G.simT;
      }else if(!DZ){
        if(!G.phase) G.phase=SKClock.newPhase('night',performance.now(),NIGHT*1000);
        G.t=SKClock.remaining(G.phase,performance.now())/1000;
      }
      if(!DZ){
        G.playT=(G.playT||0)+dt;
        G._frameAcc=(G._frameAcc||0)+dt;
        if(G._frameAcc>=FRAME_DT){G._frameAcc=0;recordFrame();}
      }
      const me=G.me;
      /* 故障：30 秒倒计时（只在夜里 update 里走），到点未修扣 5 分 */
      dmgTick(dt);
      if(!G.spectMode)sabTick();
      /* 被擒 / 倒下 / 死亡时立刻退出监控台、地道与破坏选择，避免卡在遮罩里 */
      if(!G.spectMode&&G.camView&&(!me.alive||me.downed||me.detained))closeCams(true);
      if(!G.spectMode&&G.wheel&&(!me.alive||me.downed||me.detained))closeWheel(true);
      if(!G.spectMode&&G.pipePick&&(!me.alive||me.downed||me.detained))closePipePick(true);
      if(!G.spectMode&&!DZ&&G.sabPick&&(!me.alive||me.downed||me.detained||!me.alien||me.sabUsed))closeSabPick(true);
      if(!G.spectMode&&!DZ&&G.sabTarget&&(me.sabUsed||!me.alien||!me.alive||me.downed))G.sabTarget=null;
      /* 被跟随恐慌（2026-11-21 用户裁定）：同一人持续贴近跟随 →
         被跟者对跟随者的恐慌情绪随时间上升（E+followE/s）、信任短期大扣（T−followT/s），
         封顶 followCap —— 函数积分，无档位 if。0.5s 节流。 */
      followSenseTick(dt);
      /* 保安机器人拘留倒计时：30 秒后自动释放 */
      for(const a of G.agents){
        if(!a.detained)continue;
        a.detainedT=(a.detainedT||0)-dt;
        a.moving=false; a.path=null;
        if(a.detainedT<=0){
          a.detained=false; a.detainedT=0;
          if(!G.spectMode&&a===me)toast('保安机器人解锁：你被释放了');
        }
      }
      // 玩家：活人正常走；幽灵穿墙飘；濒死/被擒不能动。旁观者只移动自己的相机幽灵。
      if(G.spectMode){
        stepSpect(dt);
      }else if(DZ){
        /* 设计者走幽灵的飞行口径（6.5 格/秒 + 直线穿墙，见 clickAt / freeFly），
           不然 A* 会把他卡在掩体外面，验不到贴着家具的任务点。 */
        if(me.path) stepMove(me,dt,6.5);
        tickDoing(me,dt);
      }else if(me.alive&&!me.downed&&!me.detained){
        if(me.path) stepMove(me,dt,moveSpeed(me));
        tickDoing(me,dt);
      }else if(!me.alive&&me.ghost){
        if(me.path) stepMove(me,dt,6.5);
        tickDoing(me,dt);
      }
      /* 拖拽声：玩家与 AI 同时结算，低频摩擦和脚步/出刀明确分开（旁观者不发声） */
      if(!G.spectMode)for(const a of G.agents) dragSound(a,dt);
      for(const a of G.agents) if(a.drag!=null)syncDragOf(a);
      // AI：死者变幽灵（只给幽灵/DEV 看，活人看不到就不必模拟）
      if(!DZ)for(const a of G.agents){
        if(a===me&&!G.spectMode)continue;
        if(!a.alive){ aiGhost(a,dt); continue; }
        if(a.downed||a.detained)continue;
        if(G.simDebug&&G.simMode)console.log('SIM ai '+a.i+' alien='+a.alien+' doing='+a.doing+' path='+(a.path?a.path.length:0));
        /* 报告赶路独占这一帧的移动（2026-11-18 超高速移动修复）。
           旧写法把 aiReportApproach 放在 aiHuman/aiAlien **之后**，两边各自
           stepMove ⇒ 赶路期间同一帧走两次：AI 2 倍速，且两套 path 互相覆盖
           造成抽搐。现在改成"赶路成功就跳过常规 AI"，任何一帧只走一次。
           _reportGo==null 时调用顺序与旧版完全一致（aiHuman → aiScanBodies），
           不改变常规帧的随机流；aiScanBodies 只置 _reportGo 不迈步，
           赶路从下一帧开始（延迟一帧，16ms 量级，肉眼不可见）。 */
        if(a._reportGo!=null&&aiReportApproach(a,dt)){
          if(G.simDebug&&G.simMode)console.log('SIM ai done '+a.i);
          continue;
        }
        const ox0=a.x,oy0=a.y;
        if(a.alien) aiAlien(a,dt); else aiHuman(a,dt);
        aiScanBodies(a,dt);
        if(!G.meet&&!G.over&&a.alive&&!a.downed&&!a.detained&&(a.stunT||0)<=0&&!(a.doing>0)&&!(a._doorWaitT>0)&&
           Math.hypot(a.x-ox0,a.y-oy0)<1e-4&&!(a._reportPlan&&a._reportPlan.direct&&a._reportPlan.wait>0)){
          a._pathCD=0;if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
          if(Math.hypot(a.x-ox0,a.y-oy0)<1e-4){a.path=null;aiIdleRoam(a,dt);}
        }
        if(Math.hypot(a.x-ox0,a.y-oy0)<1e-4)a.moving=false;
        if(G.simDebug&&G.simMode)console.log('SIM ai done '+a.i);
      }
      tickActs(dt);
      if(!DZ){
        G.trackT=(G.trackT||0)+dt;
        if(G.trackT>=0.4){G.trackT=0;
          for(const a of G.agents) if(a.alive&&(!a.downed||a.draggedBy!=null)) trackNight(a);}
      }
      // 维修火花：所有正在修的人都冒，玩家/可见 AI 都有手感
      for(const a of G.agents){
        if(a.doing>0&&a._doing==='task'){
          a._fxT=(a._fxT||0)+dt;
          if(a._fxT>=0.34){a._fxT=0;
            G.fx.push({type:'workSpark',x:a.x,y:a.y,t:0.55,dur:0.55,ang:Math.random()*6.283});
            if(a===me&&Math.random()<0.5)SND.work();
          }
        }else a._fxT=0;
      }
      // 濒死计时：到天亮才死
      if(!DZ&&G.t<=0) dawn();
      if(!DZ)checkWin();
      /* 监控台状态条：断电/恢复要在画面上立刻可见 */
      if(G.camView){
        G.camMetaT=(G.camMetaT||0)+dt;
        if(G.camMetaT>=0.25){
          G.camMetaT=0;
          const st=document.getElementById('cam-state');
          if(st){
            st.textContent=G.lightState===2?'● 信号中断 · 电闸断开':'● '+M.rooms.length+' 路在线';
            st.classList.toggle('cut',G.lightState===2);
          }
          const meta=document.getElementById('cam-meta');
          if(meta)meta.textContent='第 '+G.night+' 夜 · 剩余 '+Math.max(0,G.t).toFixed(0)+'s';
        }
      }
      if(!G.simMode)syncHud();
    }

    /* 无事可做不要站着（2026-10-31 裁定）：除开局错峰/硬控/短暂恢复外，
       不允许"非任务非维修非领取"的呆站；修完按「修故障→领申请单→巡舱」继续走。
       移动不产生情报，站着才是浪费人类时间。幽灵不修故障，巡舱即可。 */
    function aiIdleRoam(a,dt){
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
            const dx=a.x-hater.x,dy=a.y-hater.y,d=Math.hypot(dx,dy)||1;
            const R=8+Math.random()*4;
            const tx=a.x+dx/d*R, ty=a.y+dy/d*R;
            const free2=free(tx,ty)?[tx,ty]:nearestFree(tx,ty);
            tg=free2; a._avoidHuman=hater.i;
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
    function aiGhost(a,dt){
      /* 2026-11-07 用户裁定：解除「异形幽灵不做事」的硬编码。
         异形幽灵获得一次**正统破坏技能**：全局仅限发动一次，必定发动（除非游戏结束）。
         破坏走 damageRoom 的 ghost 模式 —— 故障是真实的（G.dmg / 警报 / 声音 /
         统计都照常），但幽灵不可被活人看见，所以不写目击证据。
         发动之后不再原地待机，而是和人类幽灵一样在船里游荡。 */
      if(a.alien){
        if(!G.over&&!G.meet&&!G.alienGhostSabUsed&&!a.sabUsed){
          const rooms=M.rooms.filter(r=>r.id!=='bridge'&&sabRoomOk(r.id));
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
      if(a.doing>0){if(outBlocksDoing(a))return;a.doing-=dt;if(a.doing<=0)finishDoing(a);return;}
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
      /* 修复额度耗尽（或任务做完）→ 游荡：换个舱室继续飘（幽灵是 2.4 格/秒的慢速巡游） */
      if(!a.path||!a.path.length){
        const r=M.rooms[Math.floor(Math.random()*M.rooms.length)];
        const p=randIn(r); a.path=[[p[0],p[1]]];
      }
      if(a.path) stepMove(a,dt,2.4);
    }

    /* 拖拽：玩家与 AI 共用同一套双向标记；尸体跟在拖拽者身后 0.62 格。
       被救活 / 放下 / 会议 / 死亡 / 拘留时自动松手。 */
    function draggerOf(victim){
      if(!victim)return null;
      for(const a of G.agents) if(a.drag!=null&&a.drag===victim.i)return a;
      return null;
    }
    function syncDragOf(a){
      if(!a||a.drag==null)return;
      const v=G.agents[a.drag];
      if(!v||!bodyPos(v)||!a.alive||a.downed||a.detained||G.meet||G.over){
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
      if(!v.alive&&MED_CENTER&&!a._dragAway){
        const dm=Math.hypot(a.x-MED_CENTER[0],a.y-MED_CENTER[1]);
        if(dm>(a._dragMedD0||dm)+2.2){
          a._dragAway=true;
          dragAwayNotice(a,v);
        }
      }
    }
    function startDrag(a,v,silent){
      if(!a||!v||a===v)return false;
      if(!a.alive||a.downed||a.detained)return false;
      if(!bodyPos(v)||v.draggedBy!=null)return false;
      if(a.drag!=null)releaseDragBy(a,true);
      a.drag=v.i; v.draggedBy=a.i;
      a._dragAway=false;
      a._dragMedD0=MED_CENTER?Math.hypot(a.x-MED_CENTER[0],a.y-MED_CENTER[1]):0;
      const bp0=bodyPos(v);
      logEvent('drag_start',{actor:a.i,victim:v.i,downed:!!v.downed,
        room:bp0?roomIdAt(bp0[0],bp0[1]):null,
        x:bp0?+bp0[0].toFixed(1):null,y:bp0?+bp0[1].toFixed(1):null});
      a._reportT=0; a._reportBody=null; a._reportGo=null; a._sawBody=null;
      if(a===G.me&&!G.spectMode){
        G.drag=v.i;
        const tag=document.getElementById('dragtag'); if(tag)tag.classList.remove('hide');
        if(!silent){SND.drag(0.7);hear(a.x,a.y,'drag',0.8);toast('拖拽 '+v.name+' · 移动变慢，再按 D 放下');}
      }
      if(!silent){
        const bp=bodyPos(v);
        if(bp)noticeAction(a,bp[0],bp[1],6,'drag',v);
        aiHear('drag',a.x,a.y,8,{actor:a});
        if(a!==G.me)hear(a.x,a.y,'drag',0.6);
      }
      /* R20.4：被拖者也有视野 —— 他看得见是谁在拖自己。
         只对**还活着的濒死者**记（真尸体没有认知），玩家自己拖/被拖跳过。
         这条必须写在 noticeAction 之外：那圈循环用 `w.downed` 把被拖者
         直接排除了，正是"被拖走就失忆"的根因。 */
      if(v.alive&&v!==G.me&&!v.alien){
        if(observerVisionAt(v.x,v.y,v.alien,agentAimAng(v),a.x,a.y)){
          if(!v.mind)mindReset(v);
          const evD={kind:'saw_drag',x:+a.x.toFixed(1),y:+a.y.toFixed(1),
            room:roomIdAt(a.x,a.y),subj:a.i,victim:v.i,conf:1,src:'sight'};
          evPush(v,evD);
          credAdd(v,a.i,(SKSanity.WITNESS&&SKSanity.WITNESS.dragToMed!=null)?SKSanity.WITNESS.dragToMed:EV_W.saw_drag,'dragToMed');
        }
      }
      /* R20.5：尸体被拖走的那一刻，所有正在搜它 / 正在救它的人都要中断 ——
         不许出现"人已经把尸体拖出半张图，另一个人还在原地读条"。
         施救同一条（2026-11-20 用户裁定）：**被拖拽期间救不活**，两侧一致。 */
      for(const x of G.agents){
        const sv=x._doing==='search'&&x._sv===v.i, rv=x._doing==='revive'&&x._rv===v;
        if(sv||rv){
          x.doing=0;x._dur=0;x._doing=null;x._sv=null;x._rv=null;
          if(x===G.me)toast(sv?'尸体被拖走了，搜查中断':'伤者被拖走了，施救中断');
        }
      }
      return true;
    }
    function releaseDragBy(a,silent){
      if(!a||a.drag==null)return false;
      const v=G.agents[a.drag];
      if(v&&v.draggedBy===a.i)v.draggedBy=null;
      a.drag=null;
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
    function releaseDrag(silent){ return releaseDragBy(G.me,silent); }
    function releaseAllDrags(silent){
      for(const a of G.agents) if(a.drag!=null)releaseDragBy(a,silent);
      G.drag=null;
      const tag=document.getElementById('dragtag'); if(tag)tag.classList.add('hide');
    }
    /* 拖拽声：玩家听感与 AI 听觉分开；每 1.6 秒给 AI 记一次声纹，避免刷屏 */
    function dragSound(a,dt){
      if(!G||!a||a.drag==null||!a.moving||!a.alive||a.downed)return;
      a._dragSnd=(a._dragSnd||0)+dt;
      if(a._dragSnd<0.72)return;
      a._dragSnd=0;
      const dme=Math.hypot(a.x-G.me.x,a.y-G.me.y);
      if(dme<14)hear(a.x,a.y,'drag',Math.max(0.2,0.7*(1-dme/14)));
      if(dme<14)SND.drag(SND.volAt(a.x,a.y,0.85));
      a._dragAiT=(a._dragAiT||0)+0.72;
      if(a._dragAiT>=1.6){a._dragAiT=0;aiHear('drag',a.x,a.y,8,{actor:a});}
    }
    
    /* AI 目击尸体：靠近 + 视线 → 写入身体证据 → 人类先搜尸 → 再决定是否拉铃。
       不再限制「每晚只开一次会」：同一具尸体在同一夜只能被报道一次（reportNight），
       同一夜多具尸体可以连续开会，跨夜后同一具尸体重新可报。 */
    function aiScanBodies(a,dt){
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
      if(!rescue&&!busySearch&&!a.drag&&best.draggedBy==null&&bd<2.2&&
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
    function alienReportWorth(a,v){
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
      const wit=watchersAt(a,v.x,v.y,7,a.i).filter(w=>!isMate(a,w.i)).length;
      const risk=wit>=2?F.riskWatch2:(wit===1?F.riskWatch1:1);
      /* ④ 刚被人看见过（25 秒内）就先别抛头露面 */
      const seen=recentWitness(a,25)?F.seenPenalty:1;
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
    function aiReportApproach(a,dt){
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
    function canReportBody(a,v){
      /* 报告 = 花 1/2 全局额度 + 占 1/2 本夜会议名额（2026-11-02）。
         额度见底就直接不进入"要不要报"的判断 —— 否则 AI 会走 2 秒去拉一个拉不响的铃。 */
      if((a.reportLeft|0)<=0||!nightMeetLeft())return false;
      if(v.alive&&v.downed){
        /* 濒死者不是尸体：人类只有在听到动静/掌握嫌疑时才拉铃，
           否则继续任务，避免 AI 把“发现伤者”变成 30 秒会议。 */
        if(a.alien){
          const now=evNow();
          const wits=Object.keys(a.mind.seenBy||{}).filter(k=>{
            const w=G.agents[+k];
            return w&&w.alive&&!w.downed&&now-(a.mind.seenBy[k].t||0)<20;
          });
          return !wits.length;
        }
        /* 已确定凶手必报；否则只在有实际线索/高警觉时报告，避免空耗夜晚 */
        if(bestKnownTarget(a))return true;
        if(a.mind.alert>=0.4)return true;
        /* 夜间读嫌疑：跨夜存量打 0.7 折（见 susOf） */
        return !!topSus(a,0.45,true);
      }
      /* 尸体：异形按收益/风险算一次（每具尸体只算一次，避免反复采样变成必报），人类照常报告 */
      if(a.alien){
        if(!a._reportMemo)a._reportMemo={};
        if(a._reportMemo[v.i]==null)
          a._reportMemo[v.i]=alienReportWorth(a,v)>=SKSanity.MISLEAD.threshold;
        return a._reportMemo[v.i];
      }
      return true;
    }

    /* 最近的可救目标：只认视线内的濒死者，避免 AI 隔墙“知道”谁倒了 */
    function nearestDowned(a,maxD){
      let best=null,bd=maxD;
      for(const v of G.agents){
        if(v===a||!v.alive||!v.downed)continue;
        const d=Math.hypot(v.x-a.x,v.y-a.y);
        if(d<bd&&aiCanSee(a,v.x,v.y,maxD)){bd=d;best=v;}
      }
      return best;
    }
    /* 谁会去翻尸体/伤者：人类需要证据/物资，异形需要子弹/医疗包/申请单；活着且没倒下的不搜。 */
    function nearestLootBody(a,maxD,any){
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
    function startLootSearch(a,v,dt,any){
      if(!a||!v||!bodyHasLoot(v)||(!any&&!aiWantsLoot(a,v)))return false;
      if(a.alien&&isMate(a,v.i))return false;
      if(v.draggedBy!=null)return false;
      const bp=bodyPos(v); if(!bp)return false;
      if(G.agents.some(x=>x!==a&&x._doing==='search'&&x._sv===v.i))return false;
      if(a.alien&&G.simMode&&G.simStats)G.simStats.alienLootTries++;
      if(a._lootMem)delete a._lootMem[v.i];
      const d=Math.hypot(bp[0]-a.x,bp[1]-a.y);
      if(d<2.2){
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
    function lootRun(a,dt){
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
    /* 医疗间复活调度：AI 人类没有医疗包时，会把濒死者拖到医疗间交给医疗无人机 */
    let MED_DROP=null;
    function medbotUsable(){
      return !!(G&&!G.medbotDead&&(G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft)>0);
    }
    function inMedRoom(x,y){const r=roomAt(x,y);return !!(r&&r.id==='med');}
    /* 拖拽目标点：无人机固定在医疗间正中央悬停，把人丢进医疗间任意位置它都会飞过来，
       所以目标点就是房间中心，不再追着巡逻中的机器人跑。 */
    function medDropSpot(){
      const b=medbotUsable()?botPos('medbot'):null;
      if(b&&inMedRoom(b.x,b.y))return nearestFree(b.x,b.y);
      if(!MED_DROP){const mr=M.rooms.find(r=>r.id==='med');MED_DROP=nearestFree(mr.rect[0]+mr.rect[2]/2,mr.rect[1]+mr.rect[3]/2);}
      return MED_DROP;
    }
    /* 只要在医疗间里就算到位：无人机会自己飞过来，不再要求贴近机器人 */
    function nearMedBot(v,rad){
      if(!v)return false;
      if(inMedRoom(v.x,v.y))return true;
      const b=botPos('medbot');
      return !!(b&&Math.hypot(v.x-b.x,v.y-b.y)<(rad||4.5));
    }
    /* 故障被别人修好后，正在站桩/赶路的人立即放弃，不浪费剩下的时间 */
    function dropStaleFix(a){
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
    function taskThreat(a,remain){
      if(!a||a.alien||!a.alive||a.downed)return null;
      const kn=bestKnownTarget(a);
      if(!kn)return null;
      const t=G.agents[kn.i];
      if(!t||!t.alive||t.downed||t===a)return null;
      const d=Math.hypot(t.x-a.x,t.y-a.y);
      /* 2026-11-18：删掉 `d>7` 这条固定格数 —— "追我的人我察觉得到吗"走 R5.3 同一条
         视野判据：亮舱整间可见时 20 格外逼近也看得见，暗处背对他时 6 格外也察觉不到。
         下面的 `d>3.5` 保留：那是"他没在动但已经贴到跟前"的近身预警，属位移取舍不是感知。 */
      if(!aiCanSee(a,t.x,t.y))return null;
      const closing=!!(t.moving||(t.path&&t.path.length));
      if(!closing&&d>3.5)return null;
      const travel=d/Math.max(1,moveSpeed(t));
      /* 弃修阈值随性格：激进的人剩下 1 秒也要修完，谨慎的人早早就跑（2026-10-31） */
      return (remain==null?2.5:remain)>(travel-0.6)*SKTrait.C.fleeThreshold(a)?t:null;
    }
    function fleeTask(a,t){
      const wasDoing=a._doing;
      if(wasDoing==='task'||wasDoing==='fake'||wasDoing==='fix')noticeTaskAbandon(a,wasDoing);
      a.doing=0;a._doing=null;a._taskPt=null;
      a._fleeT=3.5+Math.random()*1.5;a._fleeFrom=t?t.i:null;
      const ang=t?Math.atan2(a.y-t.y,a.x-t.x):Math.random()*6.283;
      const bx=Math.max(1,Math.min(M.bounds.w-1,
        a.x+Math.cos(ang)*(7+Math.random()*3)));
      const by=Math.max(1,Math.min(M.bounds.h-1,
        a.y+Math.sin(ang)*(7+Math.random()*3)));
      let q=nearestFree(bx,by);
      if(!free(q[0],q[1])){
        const r=M.rooms[Math.floor(Math.random()*M.rooms.length)];
        q=nearestFree(r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2);
      }
      a.path=null;a.moving=false;walkTo(a,q[0],q[1]);
      if(a===G.me&&!G.spectMode)toast('内鬼正在靠近，放弃维修');
    }
    /* 出刀前的硬线：目击者数 / 隐蔽度 / 开夜锁 / 性格冒险率。
       aiAlien 的正面追击与 turnBack 的回头刀**共用这一份**（R14：同一条只定义一次）。 */
    /* 出刀预判（2026-11-21 用户裁定）：预测每个潜在目击者沿当前朝向移动
       discoverHorizon(1.5s) 后能否看见出刀点/出刀者。
       风险 = 1−Π(1−可见权重)（任一非队友可见 → 1）；目击者全队友 → share=1。
       blocked = risk × (1 − mateShare) > 0 —— 纯函数，无 if 分支：
       「1.5 秒内不会被发现」或「目击者确定是自己队友」才出刀。 */
    function knifeDiscoveryRisk(a,tgt){
      const K=SKSanity.KNIFE,H=K.discoverHorizon;
      let invis=1,vis=0,mateVis=0;
      const F={right:[1,0],left:[-1,0],down:[0,1],up:[0,-1]};
      for(const w of G.agents){
        /* 目标本人不算"目击者"（他当然看得见自己被刀）；发现指的是第三方 */
        if(w===a||w===tgt||!w.alive||w.downed||w.detained)continue;
        const f=F[w.dir]||[1,0],sp=moveSpeed(w);
        const px=w.x+f[0]*sp*H,py=w.y+f[1]*sp*H;
        const R=Math.max(6,sightRangeAt(px,py));
        const see=aiCanSee(w,tgt.x,tgt.y,R)||aiCanSee(w,a.x,a.y,R);
        if(!see)continue;
        const d=Math.hypot(px-tgt.x,py-tgt.y);
        const wt=Math.max(0.3,Math.min(1,1.4-d/12));   /* 距离衰减：贴脸 1 → 12 格外 0.3 */
        if(isMate(a,w.i))mateVis+=wt; else vis+=wt;
      }
      invis=Math.max(0,1-vis);              /* 全员看不见 → 1 */
      const share=(vis+mateVis)>0?mateVis/(vis+mateVis):1;
      return {risk:1-invis,share:share};
    }
    function knifeWouldHitMate(a,tgt){
      if(!a||!a.alien||!tgt)return false;
      const ang=Math.atan2(tgt.y-a.y,tgt.x-a.x);
      for(const m of G.agents){
        if(m===a||m===tgt||!m.alive||m.downed)continue;
        if(isMate(a,m.i)&&inKnifeArc(a,m.x,m.y,SKSanity.REACH.knife,ang))return true;
      }
      return false;
    }
    function knifeBlocked(a,tgt){
      if(knifeLockLeft()>0)return true;
      if(knifeWouldHitMate(a,tgt))return true;
      const K=SKSanity.KNIFE;
      const r=knifeDiscoveryRisk(a,tgt);
      /* 安全 = 无目击风险 或 目击者全队友；乘积式无分支：
         blocked ⇔ risk × (1 − mateShare) > 0 */
      return r.risk*(1-r.share)>1e-6;
    }

    /* 突然回头：异形回头刀/枪、人类回头枪。给进攻第二种形状，也让带枪者能突然转身。
       只读朝向/距离/手持，不读心；冷却按人记；数值在 SKSanity.TURN。 */
    function turnBack(a,dt){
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
        if(isMate(a,v.i))return false;
        /* 保安扇形正对时宁可废刀也不进拘留区（与 aiAlien 同一条判据） */
        if(secbotWouldSee(a.x,a.y))return false;
        if(a.knife>0&&best<=SKTrait.C.knifeReach(a)&&Math.random()<T.rate*dt&&!knifeBlocked(a,v)){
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
    function stalkRun(a,dt){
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
    function gunThreatFrom(a){
      if(!G||!a||!a.alive||a.downed||a.detained||a.drag!=null)return null;
      const maxR=(SKSanity.SHOT.range||8)+1.5;
      const mem=(a.mind&&a.mind.mem)||[];
      let best=null, bd=1e9;
      for(const o of G.agents){
        if(!o||o===a||!o.alive||o.downed||o.detained)continue;
        if(a.alien&&isMate(a,o.i))continue;
        const d=Math.hypot(o.x-a.x,o.y-a.y);
        if(d>maxR||d<1.2||!losNow(o.x,o.y,a.x,a.y))continue;
        if(!G.terminator&&!lastAlienEvo(a)&&!aiCanSee(a,o.x,o.y))continue;
        let armedCue=false;
        if(lastAlienEvo(a)){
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
            /* 人类 AI 躲枪判据（不透视真值）：已确证 / 准-确证 / 当前锁定嫌疑人 / 敌对度或怀疑过线 / 被对方贴身尾随 */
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
        /* 对方朝向大致指向我（±40° 内触发，闪避保持期内放宽到 ±60° 防边界逐帧横跳）才躲避 */
        const angToMe=Math.atan2(a.y-o.y,a.x-o.x);
        const oAim=(o===G.me&&!G.spectMode&&G.aimX!=null&&G.aimY!=null)
          ?Math.atan2(G.aimY-o.y,G.aimX-o.x):agentAimAng(o);
        let dd=Math.abs(angToMe-oAim); if(dd>Math.PI)dd=2*Math.PI-dd;
        if(dd>Math.PI*((a._dodgeT||0)>0?0.34:0.22))continue;
        if(d<bd){bd=d;best=o;}
      }
      return best;
    }
    function gunDodgeStep(a,dt){
      if((a._dodgeCD||0)>0)a._dodgeCD=Math.max(0,a._dodgeCD-dt);
      const sp=moveSpeed(a), step=sp*dt;
      /* 若正处于 0.35s 侧向闪避保持期：继续沿选定向量滑步，不因刚退到掩体后失去 LOS 而下一帧立刻折返抽搐 */
      if((a._dodgeT||0)>0&&a._dodgeVec){
        a._dodgeT=Math.max(0,a._dodgeT-dt);
        if(a._dodgeT<=0)a._dodgeCD=0.65;
        const vx=a._dodgeVec[0], vy=a._dodgeVec[1];
        const nx=a.x+vx*step, ny=a.y+vy*step;
        if(free(nx,ny)&&!doorBlockedSegment(a.x,a.y,nx,ny)){
          a.x=nx; a.y=ny; a.moving=true; a.path=null;
          a.dir=Math.abs(vx)>Math.abs(vy)?(vx>0?'right':'left'):(vy>0?'down':'up');
          return true;
        }
        a._dodgeT=0; a._dodgeCD=0.65;
      }
      if((a._dodgeCD||0)>0)return false;
      const o=gunThreatFrom(a); if(!o)return false;
      const dx=a.x-o.x, dy=a.y-o.y, d=Math.hypot(dx,dy)||1;
      const px=-dy/d, py=dx/d;
      const side=a._dodgeSide||1;
      const cands=side>0
        ?[[px,py,1],[-px,-py,-1],[px*0.7+dx/d*0.7,py*0.7+dy/d*0.7,1],[-px*0.7+dx/d*0.7,-py*0.7+dy/d*0.7,-1]]
        :[[-px,-py,-1],[px,py,1],[-px*0.7+dx/d*0.7,-py*0.7+dy/d*0.7,-1],[px*0.7+dx/d*0.7,py*0.7+dy/d*0.7,1]];
      for(const [vx,vy,sd] of cands){
        const nx=a.x+vx*step, ny=a.y+vy*step;
        if(free(nx,ny)&&!doorBlockedSegment(a.x,a.y,nx,ny)){
          a.x=nx; a.y=ny; a.moving=true;
          a._dodgeSide=sd; a._dodgeVec=[vx,vy]; a._dodgeT=0.35;
          a.path=null;
          a.dir=Math.abs(vx)>Math.abs(vy)?(vx>0?'right':'left'):(vy>0?'down':'up');
          return true;
        }
      }
      return false;
    }
    function aiHuman(a,dt){
      if(G.meet||G.over)return;
      if(a.detained)return;
      if(a._pathCD>0)a._pathCD-=dt;
      dropStaleFix(a);
      if(a.doing>0&&a._doing==='task'){
        const th=taskThreat(a,a.doing)||gunThreatFrom(a);
        if(th){fleeTask(a,th);gunDodgeStep(a,dt);return;}
        /* 听到有人靠近也中断任务（与 taskThreat 区别：那条要认出+看见，这条只读脚步声） */
        if(a.mind&&a.mind.noise&&evNow()-a.mind.noise.t<2.5){
          const nz=a.mind.noise;
          if(Math.hypot(nz.x-a.x,nz.y-a.y)<7&&
            Math.random()<SKSanity.TASK_ABORT.hearRate*dt){
            fleeTask(a,null);
            if(G.simMode&&G.simStats)G.simStats.taskAborts=(G.simStats.taskAborts||0)+1;
            return;
          }
        }
      }
      if(a._fleeT>0){
        a._fleeT-=dt;
        if(gunDodgeStep(a,dt))return;
        if(!a.path||!a.path.length){
          const q=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          walkTo(a,q[0],q[1]);
        }
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        return;
      }
      if(a.doing>0){
        if(outBlocksDoing(a)){a.doing=0;a._doing=null;a._taskPt=null;a.path=null;}
        else{a.doing-=dt;if(a.doing<=0)finishDoing(a);return;}
      }
      if(a._rest>0){a._rest-=dt;aiIdleRoam(a,dt);return;}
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
      /* 已经在拖人：人进了医疗间就松手（无人机会自己飞过来）；拖拽中状态失效就松手 */
      if(a.drag!=null){
        const v=G.agents[a.drag];
        if(!v||!v.alive||!v.downed){releaseDragBy(a,true);}
        else if(!medbotUsable()){releaseDragBy(a,true);a._rest=0.2;aiIdleRoam(a,dt);return;}
        else if(nearMedBot(v)){releaseDragBy(a,true);a._rest=0.2;aiIdleRoam(a,dt);return;}
        else{
          const m=medDropSpot();
          if(Math.hypot(a.x-m[0],a.y-m[1])<1.4){
            releaseDragBy(a,true);a._rest=0.2;aiIdleRoam(a,dt);return;
          }
          if(!a.path||!a.path.length){const c0=a._pathCD||0;walkTo(a,m[0],m[1]);if(!a.path&&(a._pathCD||0)>c0){releaseDragBy(a,true);a._rest=0.2;aiIdleRoam(a,dt);return;}}
          stepMove(a,dt,moveSpeed(a));return;
        }
      }
      /* 突然回头：人类带枪也会猛地转身（只打自己已经敢开枪的人） */
      if(turnBack(a,dt))return;
      /* 医疗包优先救人：濒死者拖到天亮会失血而死，AI 会主动跑过去按 F */
      if(a.medkit>0&&(!a.path||!a.path.length)){
        const v=nearestDowned(a,7.5);
        const busy=v&&(v.draggedBy!=null||G.agents.some(x=>x!==a&&x._doing==='revive'&&x._rv===v));
        if(v&&!busy){
          if(Math.hypot(v.x-a.x,v.y-a.y)<1.7){
            a.doing=SKSanity.STAND.revive;a._dur=SKSanity.STAND.revive;a._doing='revive';a._rv=v;a.path=null;
            setAct(a,'heal',0.6,{ang:0});
          }else{walkTo(a,v.x,v.y);stepMove(a,dt,moveSpeed(a));}
          return;
        }
      }
      /* 有枪：**确证异形优先**（2026-11-20 终结者明牌后尤其重要）。
         旧写法只从 suspect / bestSusTarget 选靶，明牌写了 known 却没人读 ——
         人类明明知道谁是异形，仍然不对他开枪。现在 known 直接排第一。 */
      if(a.bullet>0){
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
          if(d<=shootR&&losNow(a.x,a.y,s.x,s.y)){
            a.path=null;a._aimAng=Math.atan2(s.y-a.y,s.x-a.x);
            if(fireShot(a,s))a._rest=0.2;
            return;
          }
          if(gunDodgeStep(a,dt))return;
          if(d<chaseR){
            if(a._shootFor!==si){a.path=null;a._pathCD=0;a._shootFor=si;}
            if(!a.path||!a.path.length)walkTo(a,s.x,s.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }else a._shootFor=null;
      }else a._shootFor=null;
      if(gunDodgeStep(a,dt))return;
      /* 没有医疗包但医疗无人机可用：把视线内的濒死者拖进医疗间，交给机器人复活。
         只排除"自己刚开枪打倒的人"，避免救活自己刚制服的嫌疑人。 */
      if(a.medkit<1&&medbotUsable()){
        const v=nearestDowned(a,8.5);
        if(v&&v.draggedBy==null&&v.killedBy!==a.i&&!inMedRoom(v.x,v.y)){
          if(Math.hypot(v.x-a.x,v.y-a.y)<1.9){
            startDrag(a,v);
            const m=medDropSpot();
            if(!a.path||!a.path.length)walkTo(a,m[0],m[1]);
            stepMove(a,dt,moveSpeed(a));return;
          }
          walkTo(a,v.x,v.y);stepMove(a,dt,moveSpeed(a));return;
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
              /* 保持 4.5~6.5 格随行观察距离，不原地木桩站定 */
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
      if(!sideSkip&&lootRun(a,dt))return;
      /* 人类跟踪（2026-11-21）：与搜尸同级，低概率起意、只在任务间隙 */
      if(!sideSkip&&stalkRun(a,dt))return;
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
      if(a.path&&a.path.length){ stepMove(a,dt,moveSpeed(a)); return; }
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
      if(a.tIdx>=a.tasks.length){ aiIdleRoam(a,dt); return; }
      /* 听从安排（2026-11-03 用户裁定）：领袖当众说过"你去某舱"，
         就把那个舱的任务换到当前位 —— 服从概率 = 本局号召力 ×「我有多信他」。
         号召力 0 的局一个都不听、1 的局全都听，**两端都不截断**。
         命令只在本夜有效（天亮重排，不留跨夜的隐性指令）。
         没照办的人记 `orderBroke`：那是能被同舱的人看见的事实（下次会议有人会提）。 */
      {
        const od=a.mind&&a.mind.order;
        if(od&&od.night===G.night){
          a.mind.order=null;
          const idx=a.tasks.findIndex((t,ix)=>ix>=a.tIdx&&M.points[t].room===od.room);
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
        else{aiIdleRoam(a,dt);return;}
      }
      if(Math.hypot(p.x-a.x,p.y-a.y)<2.8){
        const th=taskThreat(a,p.dur)||gunThreatFrom(a);
        if(th){fleeTask(a,th);gunDodgeStep(a,dt);return;}
        a.doing=p.dur; a._dur=a.doing; a._doing='task';
        a._taskPt=a.tasks[a.tIdx];
        /* 看见做任务（进行中）+15（2026-11-21 用户裁定）：同一任务只广播一次 */
        credBroadcast(a,'taskDoing',a.x,a.y);
      }else{
        walkTo(a,p.x,p.y);
        if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
        else aiIdleRoam(a,dt);
      }
    }
    /* ---- 藏尸点 / 藏尸对象 ---- */
    const HIDE_SPOTS={};
    function hideSpotFor(rid){
      if(Object.prototype.hasOwnProperty.call(HIDE_SPOTS,rid))return HIDE_SPOTS[rid];
      const r=M.rooms.find(q=>q.id===rid);
      if(!r){HIDE_SPOTS[rid]=null;return null;}
      const [x0,y0,w,h]=r.rect, cx=x0+w/2, cy=y0+h/2;
      let best=null,bestScore=-1e9;
      for(let y=y0+0.7;y<=y0+h-0.7;y+=0.6){
        for(let x=x0+0.7;x<=x0+w-0.7;x+=0.6){
          if(!free(x,y)||!inPoly(x,y,r.poly))continue;
          if(M.cover.some(c=>x>=c.x-0.3&&x<=c.x+c.w+0.3&&y>=c.y-0.3&&y<=c.y+c.h+0.3))continue;
          let score=0,doorD=1e9,pointD=1e9;
          for(const d of (G.doors||[])){
            if(d.x<x0-1||d.x>x0+w+1||d.y<y0-1||d.y>y0+h+1)continue;
            doorD=Math.min(doorD,Math.hypot(x-d.x,y-d.y));
          }
          for(const p of M.points){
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
    function hideRoomFor(rid,x,y){
      const med=M.rooms.find(r=>r.id==='med');
      const mc=med?nearestFree(med.rect[0]+med.rect[2]/2,med.rect[1]+med.rect[3]/2):null;
      const cands=[];
      for(const r of M.rooms){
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
    /* 医疗间中心：判断“拖尸是不是在往医疗间走” */
    const MED_CENTER=(function(){
      const r=M.rooms.find(q=>q.id==='med');
      return r?[r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2]:null;
    })();
    /* 目击者看到“尸体被拖离医疗间” → 只加嫌疑，不写 known（拖尸人类也会做） */
    function dragAwayNotice(a,v){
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
    function findHideBody(a){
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
    function recentWitness(a,sec){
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
       半径与 witnessAlienAction 的 6 格取证一致，避免"规则看不见、实际被看到"。 */
    /* ---- 出手隐蔽性（2026-11-01）----
       理智层要的是"这一下有多显眼"，不是"几个人在 6 格内"。这里只负责把游戏状态
       换成暴露度需要的输入，权重与汇总的数学全在 js/ai/sanity.js（纯函数、可单测）。
       sightRangeAt 与玩家侧 visibleAt 同一口径：亮房整间、亮走廊 12 格、暗房 2.8 格 ——
       以前 AI 一律按 6 格数人头，亮房里 10 格外的证人它根本看不见，
       于是会当着人出刀而自以为没人发现（会议室对角线 44.9 格）。 */
    function sightRangeAt(x,y){
      const r=roomAt(x,y);
      if(r&&G.lit[r.id]){
        /* 与 observerVisionAt 同一条视口上限：预筛半径不大于"屏幕能看到的范围"
           （42×16 的会议室不再返回 48 格，那是 AI 多看的根源）。 */
        return Math.min(Math.max(r.rect[2],r.rect[3])*SGT.litRoomMul,
          Math.max(SGT.litViewHalfW,SGT.litViewHalfH));
      }
      if(!r&&inCorr(x,y)&&G.corrLit)return SGT.corrR;
      return HUMAN_DARK_R;
    }
    /* 逃逸距离：出刀后 killer.redT=RED_BODY.dur 红身，离门/管道口越近越容易走干净 */
    function exitDistAt(x,y){
      let best=1e9;
      for(const d of (G.doors||[]))best=Math.min(best,Math.hypot(d.x-x,d.y-y));
      for(const q of M.pipes)best=Math.min(best,Math.hypot(q.x-x,q.y-y));
      return best;
    }
    /* 暴露度 ∈ [0,1]：0 = 完全没人看得见，1 = 一群人围着看。
       except = 这一刀的**受害者**：他当然看得见，但他躲不掉，不能算进"可避免的暴露"，
       否则任何一次出手都会自带 1.0 的暴露分，理智线永远过不去。 */
    function exposureAt(a,x,y,except){
      const R=Math.max(HUMAN_LIGHT_R,sightRangeAt(x,y));
      const ws=[];
      for(const w of G.agents){
        if(w===a||w===except||!w.alive||w.downed||w.detained||isMate(a,w.i))continue;
        if(attention(w)!=='online')continue;
        const d=Math.hypot(w.x-x,w.y-y);
        if(d>R||!aiCanSee(w,x,y,R))continue;
        ws.push(SKSanity.witnessWeight(d,R,w.doing>0));
      }
      return SKSanity.exposure(ws,SKSanity.escapeCost(exitDistAt(x,y)));
    }
    /* 「人群密度」这个纯距离口径（crowdAt）2026-11-18 已删除：
       它的三处用途（出刀 / 破坏 / 拉闸的"在人群里就不干"）全部并入下面 watchersAt
       的"有几个人**能看见**"一条判据（R5.3）。见 docs/CORE_RULES.md R5.3「实现已对齐」。 */
    /* 数"有几个人能看见这一下"。
       ⚠ 半径不能只调用方给多少就量多少：以前刀口那条固定 6 格，
       而亮舱/亮走廊按 `sightRangeAt` 是**整间可见**（会议室对角 42 格）——
       于是异形会当着满屋子人出刀，还自以为没人看见。
       现在取两者的较大值：调用方的 `rad` 只是"我至少关心这么远"，
       真正的可见性判据仍然是那条全船统一的 `aiCanSee`（亮区整片、暗处近身圆）。 */
    function watchersAt(a,x,y,rad,except){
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
    /* 报告前的"不在场"落点：先去 6~24 格外的房间晃一圈，再回现场 */
    function reportAlibiSpot(a){
      const cands=[];
      for(const r of M.rooms){
        if(r.id==='bridge')continue;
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
    function alienAudienceInfo(a){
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
    function audienceHotRooms(a){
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
    function disguiseOptions(a,aud){
      const D=SKSanity.DISGUISE, out=[], now=(G.playT||0), hot=audienceHotRooms(a);
      const multi=!!aud&&aud.n>=D.multiAudience;
      const WIT=SKSanity.WITNESS, base=WIT.taskDoing;
      const push=(o)=>{
        const ck=o.kind==='realFix'?'fixDone':(o.kind==='realRevive'?'revive':
          (o.kind==='breakerOn'?'breakerOn':null));
        o.credKey=ck||null;
        o.valueMul=ck&&WIT[ck]!=null?WIT[ck]/base:1;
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
          if(w===a||!w.alive||!w.downed||isMate(a,w.i))continue;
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
      /* ③ 当众合闸：闸杆太远就不为它跑一趟（和任务点同一个 spotR）。
         与假动作同闸：只有 cooldown + 分数门槛，不设"每夜一次"。 */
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
        /* 2026-11-19：不再只在「快做完」时停 —— 在 30%~100% 之间随机收手 */
        dur:(D.dur.fakeTask[0]+Math.random()*D.dur.fakeTask[1])*(0.3+Math.random()*0.7),pt:pick5.i,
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
    function disguiseRiskParts(a,aud,spot){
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
    function alienPlan(a,td){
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
      let scSb=-1,sbRoom=null;
      if(!a.sabUsed){
        for(const r of M.rooms){
          if(r.id==='bridge'||!sabRoomOk(r.id))continue;
          /* 刚因为"有人看着"放弃过的舱室，8 秒内不再选 —— 否则每 0.5 秒重算
             又选回同一间，异形会在门口反复横跳 */
          if(a._sabSkipRoom===r.id&&evNow()<a._sabSkipUntil)continue;
          const sp=sabSpot(r.id); if(!sp)continue;
          let s=SKTeam.SABOTAGE_VALUE*left-walk(Math.hypot(sp.x-a.x,sp.y-a.y))-1;
          /* 配电室里还没断电时，拆「电路维修点」意义不大 —— 先拉闸，拆设备放到断电之后 */
          if(r.id==='power'&&G.lightState!==2)s-=4;
          if(s>scSb){scSb=s;sbRoom=r.id;}
        }
      }
      /* 拆机器人也进效用表（2026-11-01）：机器人只能被刀/枪瘫痪（用户裁定），
         所以刀没了就不列入候选 —— 破坏技与机器人彻底无关。 */
      let scBot=-1,botKind=null;
      if(a.knife>0){
        const sec=q=>{if(G.secbotDead)return null;const p2=botPos('secbot');
          return p2&&secbotRaidOk(a,p2)?p2:null;};
        const med=()=>{if(G.medbotDead)return null;return botPos('medbot');};
        const q1=sec(),q2=med();
        if(q1){const s=SKTeam.BOT_SEC_VALUE*left-walk(Math.hypot(q1.x-a.x,q1.y-a.y));
          if(s>scBot){scBot=s;botKind='secbot';}}
        if(q2){const s=SKTeam.BOT_MED_VALUE*left-walk(Math.hypot(q2.x-a.x,q2.y-a.y));
          if(s>scBot){scBot=s;botKind='medbot';}}
      }
      /* 出刀机会的价值必须压过跑图类行为：贴脸 12、可追 9 ——
         否则异形会当着猎物拆设备（首版实测：在保安面前优先拆军械库而不砍装甲）。
         远距 2 = 追不上的目标，这时破坏/拉闸的跑图才有意义。 */
      /* 刀没了就不存在"出刀机会"：chase 必须归零（2026-11-01 修）。
         旧版 chase 恒为 12/9/2，而拉闸上限 9.5、破坏上限 7.0 ——
         只要 5 格内有活人，破坏永远选不上；刀用完时 chase 仍是 12，
         整夜只会游荡，效用表被一个常数架空。 */
      /* 开夜封锁期内"出刀机会"没有价值（2026-11-02），否则异形会贴到猎物身边干等 */
      const chase=(a.knife>0&&knifeLockLeft()<=0)?
        (td<SKTrait.C.knifeReach(a)?12:(td<5?9:2)):0;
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
            const s=DG.planValue*sc-walk(spot.dist);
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
      return{id:'sabotage',room:sbRoom,score:scSb};
    }
    function alienSupport(a,dt){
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
          if(d<2.2){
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
      /* 有申请单且缺子弹 → 军械补给点（与人类同一条补给规则，尊重冷却） */
      if(a.qual>0&&a.bullet<1&&supplyCoolLeft('ammo')<=0){
        const sp=supplyPoints().find(q=>q.item==='ammo');
        if(sp){
          if(Math.hypot(sp.x-a.x,sp.y-a.y)<1.7){
            a.path=null;a.moving=false;a.doing=SUPPLY_AMMO_TIME;a._dur=SUPPLY_AMMO_TIME;a._doing='ammo';return true;
          }
          if(!a.path||!a.path.length)walkTo(a,sp.x,sp.y);
          stepMove(a,dt,moveSpeed(a));return true;
        }
      }
      /* 翻尸体拿子弹/医疗包/申请单 */
      if(lootRun(a,dt))return true;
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
    function ambushSpotFor(rid,sp){
      const r=M.rooms.find(q=>q.id===rid);
      if(!r||!sp)return null;
      const AB=SKSanity.AMBUSH||{minR:2.8,maxR:5.5};
      let best=null,bs=-1e9;
      for(let k=0;k<18;k++){
        const p=randIn(r);
        if(!free(p[0],p[1]))continue;
        const d=Math.hypot(p[0]-sp.x,p[1]-sp.y);
        if(d<AB.minR||d>AB.maxR)continue;
        const sc=-exposureAt(null,p[0],p[1])*2+(d-AB.minR)*0.2;
        if(sc>bs){bs=sc;best=[p[0],p[1]];}
      }
      return best;
    }
    function alienMateRevive(a,dt){
      if(!a||!a.alien||a.doing>0)return false;
      /* 若正在拖着已知濒死队友前往医疗间：送达后放下交给医疗机器人 */
      if(a.drag!=null){
        const dv=G.agents[a.drag];
        if(dv&&dv.alive&&dv.downed&&isMate(a,dv.i)){
          if(!medbotUsable()){releaseDragBy(a,true);return false;}
          const m=medDropSpot();
          if(nearMedBot(dv)||Math.hypot(a.x-m[0],a.y-m[1])<1.4){
            releaseDragBy(a,true);return true;
          }
          if(!a.path||!a.path.length){const c0=a._pathCD||0;walkTo(a,m[0],m[1]);if(!a.path&&(a._pathCD||0)>c0){releaseDragBy(a,true);return false;}}
          stepMove(a,dt,moveSpeed(a));return true;
        }
        return false;
      }
      /* 1. 有医疗包：优先直接施救视野内的已知濒死队友 */
      if(a.medkit>=1){
        let v=null,bd=8;
        for(const w of G.agents){
          if(w===a||!w.alive||!w.downed||!isMate(a,w.i))continue;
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
      if(medbotUsable()){
        let v=null,bd=10;
        for(const w of G.agents){
          if(w===a||!w.alive||!w.downed||w.draggedBy!=null||!isMate(a,w.i)||inMedRoom(w.x,w.y))continue;
          const d=Math.hypot(w.x-a.x,w.y-a.y);
          if(d<bd&&aiCanSee(a,w.x,w.y,10)){bd=d;v=w;}
        }
        if(v){
          if(bd<1.9){
            startDrag(a,v);
            const m=medDropSpot();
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
    function huntSpotFor(a){
      if(G&&G.terminator){
        const tr=roomAt(a.x,a.y)||M.rooms.find(q=>q.id==='bridge')||M.rooms[0];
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
    function alienPipeMove(a,dt,tgt,td){
      if(!tgt||td<=15||a._pipeCD>0||a.drag!=null||(G&&G.terminator)){a._pipePlan=null;return false;}
      const from=nearPipe(a);
      if(from){
        let best=null,bd=1e9;
        for(const q of M.pipes){
          if(q===from)continue;
          const d=Math.hypot(q.x-tgt.x,q.y-tgt.y);
          if(d<bd){bd=d;best=q;}
        }
        if(best&&bd<td-4){
          a.x=best.x;a.y=best.y;a.path=null;a._pipeCD=SKSanity.PIPE.cooldown;a._pipePlan=null;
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
          let plan=null,gain=5;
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
    function aiAlien(a,dt){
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
            const ang=Math.atan2(a.y-ep.y,a.x-ep.x)||Math.random()*6.283;
            const bx=Math.max(1,Math.min(M.bounds.w-1,a.x+Math.cos(ang)*8));
            const by=Math.max(1,Math.min(M.bounds.h-1,a.y+Math.sin(ang)*8));
            const q=nearestFree(bx,by);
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
      dropStaleFix(a);
      if(a.doing>0){
        /* ---- 假动作的反侦察 / 防备（2026-11-19 用户裁定）----
           ① 发现有非队友看得见我在演 → 干脆把这件事**真做完**（不再硬演给证人看）；
           ② 只听到脚步、还没被看见 → 有概率提前收手，先躲开。
           两条都只读「谁看得见我 / 我听见谁」，不读心智真值。 */
        if(a._doing==='fake'&&!a._fakeReal){
          /* 必须再按真实距离筛一次：watchersAt 的半径会被视野下限抬高到 7 格 */
          const near=watchersAt(a,a.x,a.y,1.6).filter(w=>!isMate(a,w.i)&&
            Math.hypot(w.x-a.x,w.y-a.y)<=1.6).length;
          const seen=watchersAt(a,a.x,a.y,5.5).filter(w=>!isMate(a,w.i)).length;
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
      if(turnBack(a,dt))return;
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
          /* 与玩家同一条距离（旧写 2.6，比玩家松 0.2 格）：贴着尸体才准拉铃 */
          if(d<=SKSanity.MEET.reportR&&losNow(a.x,a.y,bp[0],bp[1])){
            /* 回到自己做的尸体旁：四周没人时先把死者身上的物资摸走，再拉铃报案 */
            if(aiWantsLoot(a,v)&&!watchersAt(a,bp[0],bp[1],7,v).length){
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
          const wit=recentWitness(a,20);
          /* 2026-11-02：报告不再有"拖时间"收益（会议不占夜晚时间），
             收益改成**误导价值**（现成的靶子 / 可栽赃的人）。
             但"杀了人自己报案"这个经典打法**保留**：没人看见时它是最强的误导动作
             （把自己摆在发现者位置上，还能把票引向别人），所以给一个下限 0.55；
             被人看见过就压到一半以下。 */
          const worth=Math.max(alienReportWorth(a,v),wit?0:0.55);
          const p=wit?worth*0.5:worth;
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
          if(isMate(a,h.i))continue;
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
          const exp=exposureAt(a,hx,hy,seenNow?h:null);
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
      const td=tgt?Math.hypot(tx-a.x,ty-a.y):1e9;
      /* 位移目的地（看不见人时的"去找人"）：只给管道机动用，不进任何攻击判定 */
      const hunt=tgt?null:huntSpotFor(a);
      const pipeTgt=tgt?{x:tx,y:ty}:hunt;
      const pipeD=hunt&&!tgt?Math.hypot(hunt.x-a.x,hunt.y-a.y):td;
      /* 异形有子弹也会开枪：远距离/没刀时优先用枪，仅真正开枪时才清路径与扭头，避免未命中概率时每帧抽搐 */
      if(a.bullet>0&&tgt&&!isMate(a,tgt.i)&&(td>SKSanity.REACH.knife||a.knife<=0)&&
        td<=SKSanity.SHOT.range&&losNow(a.x,a.y,tgt.x,tgt.y)){
        if((a._shotCheckCD=(a._shotCheckCD||0)-dt)<=0){
          a._shotCheckCD=0.35;
          if(Math.random()<SKSanity.SHOT.alienFireP){
            a.path=null;a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
            fireShot(a,tgt);return;
          }
        }
      }
      if(a.bullet>0&&(!tgt||td>SKSanity.SHOT.range)&&(a._botShotCD=(a._botShotCD||0)-dt)<=0){a._botShotCD=SKSanity.SHOT.botShotCheck;
        for(const k of ['medbot','secbot']){const bp=botDead(k)?null:botPos(k),pr=k==='medbot'?SKSanity.SHOT.alienMedbotP:SKSanity.SHOT.alienSecbotP;if(bp&&Math.hypot(bp.x-a.x,bp.y-a.y)<=SKSanity.SHOT.range&&losNow(a.x,a.y,bp.x,bp.y)){if(Math.random()<pr){a.path=null;a._aimAng=Math.atan2(bp.y-a.y,bp.x-a.x);fireShotBot(a,k);return;}}}}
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
        const crowd=watchersAt(a,a.x,a.y,8,null).filter(w=>!isMate(a,w.i));
        const prey=(seenNow&&td<6.5)||(crowd.length===1&&Math.hypot(crowd[0].x-am.x,crowd[0].y-am.y)<5.5);
        if(a.knife<=0||!faultAlive||evNow()>am.until||crowd.length>=SKSanity.KNIFE.witnessCap||prey){
          if(prey&&crowd.length===1&&!tgt){a.target=crowd[0];tgt=crowd[0];}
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
        /* 拆机器人：刀攻击走 knifeBot（与玩家 Q 同一条），不消耗破坏技名额 */
        if(a._plan.id==='bot'&&a._plan.kind){
          const q=botPos(a._plan.kind);
          if(q){
            const d=Math.hypot(q.x-a.x,q.y-a.y);
            if(d<1.8){
              if(a.knife>0&&knifeBot(a,a._plan.kind))a._botCD=10;
              a._plan=null;return;
            }
            if(!a.path||!a.path.length)walkTo(a,q.x,q.y);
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
              const wc=watchersAt(a,br.x,br.y,8,null).filter(w=>!isMate(a,w.i)).length;
              const conceal=1-exposureAt(a,br.x,br.y);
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
            a._breakerGoal=null;
            a._fakeKind=(g.kind==='fakeTask')?'task':(g.kind==='breakerOn'?'breaker':'repair');
            a._fakePt=(g.pt!=null?g.pt:null);
            a.doing=g.dur;a._dur=g.dur;
            a._doing=(g.kind==='breakerOn'?'breaker':'fake');
            return;
          }
          if(!a.path||!a.path.length)walkTo(a,g.x,g.y);
          stepMove(a,dt,moveSpeed(a));return;
        }else if(a._plan.id==='sabotage'&&a._plan.room&&sabRoomOk(a._plan.room)){
          /* 落点只在选定舱室时抽一次并缓存：每帧重抽会让它一直改目标 */
          if(!a._sabSpot||a._sabSpot.room!==a._plan.room)a._sabSpot=sabSpot(a._plan.room);
          const sp=a._sabSpot;
          if(sp){
            /* 理智线：动手前先确认那台设备周围没人看着，有人就换一间、8 秒内不再选 */
            const S=SKSanity.SABOTAGE;
            const wc=watchersAt(a,sp.x,sp.y,7,null).filter(w=>!isMate(a,w.i)).length;
            const conceal=1-exposureAt(a,sp.x,sp.y);
            /* 同上：破坏也不再用固定格数数"人群"，只数**能看见这一下的人** */
            if(wc>=S.witnessCap||conceal<S.minConceal){
              a._sabSkipRoom=a._plan.room;a._sabSkipUntil=evNow()+8;
              a._sabSpot=null;a._plan=null;return;
            }
            /* **进舱即下手，不需要走到那台设备前**（2026-11-01 用户裁定）。
               破坏点仍然是任务点上的那台设备（G.dmg 的坐标就是它），
               但异形本人不必"蹲在设备前拆"—— 那样既不拟真，也让破坏变得很难做成。
               玩家侧 sabTick 同口径：进入舱室即引爆。 */
            if(roomIdAt(a.x,a.y)===a._plan.room){
              const rid=a._plan.room;
              a._plan=null;a._sabSpot=null;
              damageRoom(a,rid,sp);
              return;
            }
            if(!a.path||!a.path.length)walkTo(a,sp.x,sp.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }
        a._plan=null;   /* 计划失效（房间被拆掉/已断电等）：下一帧重算 */
      }
      /* 机器人：有刀就先出刀砍装甲（消耗刀数，按保安 2 / 医疗 1 的 HP 结算，
         与玩家 Q 完全同一条 knifeBot 入口）；刀用完了才动用每夜一次的破坏技直接停摆。
         2026-10-31 收紧：保安默认不碰，必须先满足 secbotRaidOk（房间里认出 2 名以上队友
         + 有一个共同捕杀目标）才列为候选；无人机仍然是高价值目标（它挡救援）。 */
      {
        let bk=null,bp=null,bd=8;
        for(const k of ['secbot','medbot']){
          if(k==='secbot'){
            if(G.secbotDead)continue;
            const q=botPos('secbot');
            if(!q||!secbotRaidOk(a,q))continue;
            const d=Math.hypot(q.x-a.x,q.y-a.y);
            if(d<bd){bd=d;bk=k;bp=q;}
            continue;
          }
          if(G.medbotDead)continue;
          const q=botPos('medbot'); if(!q)continue;
          const d=Math.hypot(q.x-a.x,q.y-a.y);
          if(d<bd){bd=d;bk=k;bp=q;}
        }
        if(bk&&bp&&td>5&&a._botCD<=0){
          if(bd<1.8){
            /* 有刀先用刀：消耗刀数、按装甲 HP 结算（与玩家 Q 共用 knifeBot 入口）。
               2026-11-01 用户裁定：机器人/无人机**只能被刀或枪瘫痪**，
               破坏技不再能停摆机器人 —— 破坏技只对舱室设备生效。 */
            if(a.knife>0&&knifeBot(a,bk)){a._botCD=10;return;}
          }else if(a.knife>0){
            /* 手里有刀才值得为机器人跑一趟（刀没了就轮不到它了） */
            if(!a.path||!a.path.length)walkTo(a,bp.x,bp.y);
            stepMove(a,dt,moveSpeed(a));return;
          }
        }
      }
      /* 旧的「随机选房 + td>5」破坏调度已删除（2026-11-01）：
         拉闸/破坏统一走上面的行为效用表（alienPlan），不再有专属角色与互斥门槛。 */
      /* 正在拖尸：先拖到藏尸点；若活人贴脸且看得见，松手应战。
         计划性的破坏技优先于机会性的藏尸，所以这一段排在破坏之后。 */
      if(a.drag!=null){
        const v=G.agents[a.drag];
        if(!v||!bodyPos(v))releaseDragBy(a,true);
        else{
          /* 拖尸尽量避开活人：有非队友在 6.5 格内且看得见，先松手走开，
             过几秒再回来；比拖着尸体从人堆里穿过更安全。 */
          const seen=watchersAt(a,a.x,a.y,6.5).filter(w=>!isMate(a,w.i));
          if(seen.length){
            releaseDragBy(a,true);a._hideCD=8;a._hideSpot=null;a._hideRoom=null;
            return;
          }
          const danger=!!(tgt&&seenNow&&td<4.5);
          if(!danger){
            const vp=bodyPos(v);
            const spot=a._hideSpot||hideSpotFor(a._hideRoom||roomIdAt(vp[0],vp[1]));
            if(!spot)releaseDragBy(a,true);
            else if(Math.hypot(a.x-spot[0],a.y-spot[1])<1.2){
              releaseDragBy(a,true);
              a._hideCD=25;a._hides=(a._hides||0)+1;a._hideSpot=null;a._hideRoom=null;
              return;
            }else{
              if(!a.path||!a.path.length){const c0=a._pathCD||0;walkTo(a,spot[0],spot[1]);if(!a.path&&(a._pathCD||0)>c0){releaseDragBy(a,true);a._hideCD=12;a._hideSpot=null;a._hideRoom=null;return;}}   /* 藏尸点走不到就松手 + 12 秒冷却，别抱着尸体杵着 */
              stepMove(a,dt,moveSpeed(a));return;
            }
          }else releaseDragBy(a,true);
        }
      }
      /* 藏尸：附近没有活人、没有目击者时，把尸体拖到房间角落/远离门与任务点处。
         濒死者还可能有救，只有确实没人可追（>12 格）才拖；每夜最多 2 次并有冷却；
         藏尸目的地永远排除医疗间/会议室，并尽量拖到离医疗间更远的舱室，
         降低尸体被医疗无人机/队友发现并复活的机会。 */
      if(!a.drag&&(a._hideCD||0)<=0&&(a._hides||0)<2&&!recentWitness(a,25)){
        const v=findHideBody(a);
        const bp=v?bodyPos(v):null;
        const busy=!!(v&&v.alive&&v.downed);
        if(bp&&td>(busy?12:6)){
          /* 有人在看就不动手：藏尸本身不能制造目击者 */
          const seen=watchersAt(a,bp[0],bp[1],6.5).filter(w=>!isMate(a,w.i));
          if(seen.length){a._hideCD=7;}
          else{
            const dest=hideRoomFor(roomIdAt(bp[0],bp[1]),bp[0],bp[1]);
            const spot=hideSpotFor(dest);
            if(spot&&Math.hypot(bp[0]-spot[0],bp[1]-spot[1])>2.0){
              if(Math.hypot(bp[0]-a.x,bp[1]-a.y)<2.0){
                a._hideSpot=spot;a._hideRoom=dest;a.path=null;
                if(startDrag(a,v))return;
                a._hideSpot=null;a._hideRoom=null;
              }
              if(!a.path||!a.path.length)walkTo(a,bp[0],bp[1]);
              stepMove(a,dt,moveSpeed(a));return;
            }
          }
        }
      }
      if(a.knife<=0&&alienSupport(a,dt))return;
      /* 有刀但附近无可下手目标：也顺手翻尸/补给/装忙，不是只会直线追人 */
      if(a.knife>0&&td>12&&alienSupport(a,dt))return;
      /* 管道排在补给/伪装之后、没刀游荡之前，否则刀用完永远走不到管道口 */
      if(alienPipeMove(a,dt,pipeTgt,pipeD))return;
      if(a.knife<=0){ // 没刀了就游荡（先尝试补给/翻尸/假装维修/做任务换弹）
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
        a._aimAng=Math.atan2(tgt.y-a.y,tgt.x-a.x);
        if(secbotWouldSee(a.x,a.y)){
          a._secAvoidT=2.5;a.target=null;a.path=null;a._pathCD=0;
          const r=G.terminator?(roomAt(a.x,a.y)||M.rooms[0]):M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const p=randIn(r);walkTo(a,p[0],p[1]);stepMove(a,dt,moveSpeed(a));
          return;
        }
        /* 理智兜底：两条与性格无关的硬线先过——① 目击者≥witnessCap(3)放弃；
           ② 隐蔽度 1-exposure<minConceal 换时机（抓"亮房 10 格外有人"）。
           过后性格才在 0.34~0.66 浮动；与回头刀共用 knifeBlocked（2026-11-19）。 */
        if(knifeBlocked(a,tgt)){
          if(!a._avoid)a._avoid={};
          a._avoid[tgt.i]=evNow()+12;
          a.target=null;a.path=null;
          const q=SKT2Space.idleSpot(SKT2Space.idleRoom(roomAt(a.x,a.y)));
          walkTo(a,q[0],q[1]);stepMove(a,dt,moveSpeed(a));
          return;
        }
        knife(a,tgt); return;
      }
      /* 追击途中若正对敌方枪口锥（非贴脸出刀距离），先侧向走位躲避 */
      if(td>(SKTrait.C.knifeReach(a)+0.8)&&gunDodgeStep(a,dt))return;
      /* 追击全程连续移动：没有随机停顿；A10（2026-11-20）路径绑定目标 +
         判定点(tx/ty)移动 ≥0.8 格就每 0.2 秒重排一次 —— 只认实时可见点或最后目击快照，不读全图坐标 */
      if(tgt&&a.path&&a.path.length){const e=a.path[a.path.length-1];a._repathT=(a._repathT||0)+dt;
        if(a._pathFor!==tgt.i)a.path=null;
        else if(a._repathT>=0.2){a._repathT=0;if(Math.hypot(tx-e[0],ty-e[1])>=0.8)a.path=null;}}
      if(!a.path||!a.path.length){
        walkTo(a,tx,ty);a._pathFor=tgt?tgt.i:null;
        if(a.path&&a.path.length>1&&pathClear(a.x,a.y,a.path[1][0],a.path[1][1]))a.path.shift();
      }
      stepMove(a,dt,moveSpeed(a));
    }
    
    /* ---- 动作表现（纯视觉，不改变判定）：出手/受击短动作 ---- */
    function setAct(a,kind,dur,extra){
      if(!a)return;
      a.act=Object.assign({kind,dur,t:0},extra||{});
      if(Number.isFinite(a.act.ang))a._aimAng=a.act.ang;
    }
    function tickActs(dt){
      for(const a of G.agents){
        /* 红身与击杀加速各自独立递减 —— 时长相等只是巧合，不许互相推导 */
        if(a.redT>0)a.redT=Math.max(0,a.redT-dt);
        if(a.rushT>0)a.rushT=Math.max(0,a.rushT-dt);
        if(a.stunT>0)a.stunT=Math.max(0,a.stunT-dt);
        /* 钻管道冷却：玩家与 AI 同一个计时（以前只有 AI 那条路递减，玩家根本不进这里） */
        if(a._pipeCD>0)a._pipeCD=Math.max(0,a._pipeCD-dt);
        if(!a.act)continue;
        a.act.t+=dt;
        if(a.act.t>=a.act.dur)a.act=null;
      }
    }
    function actOffset(a){
      if(!a.act)return null;
      const p=Math.min(1,a.act.t/a.act.dur), k=Math.sin(Math.min(1,p/0.6)*Math.PI);
      if(a.act.kind==='stab')
        return {x:Math.cos(a.act.ang)*a.act.lunge*k*VIEW.s,y:Math.sin(a.act.ang)*a.act.lunge*k*VIEW.s};
      if(a.act.kind==='shoot')
        return {x:-Math.cos(a.act.ang)*0.16*k*VIEW.s,y:-Math.sin(a.act.ang)*0.16*k*VIEW.s};
      if(a.act.kind==='hurt')
        return {x:Math.cos(a.act.ang)*0.20*k*VIEW.s,y:Math.sin(a.act.ang)*0.20*k*VIEW.s};
      if(a.act.kind==='pickup') return {x:0,y:0.10*k*VIEW.s};
      if(a.act.kind==='heal') return {x:0,y:0.06*k*VIEW.s};
      return null;
    }

    /* 开夜封锁剩余秒数：>0 时任何阵营都不能出刀（当前 0，规则已移除） */
    function knifeLockLeft(){
      if(!G)return 0;
      /* 暂停（含门禁/DEV 的冻结态）时不计：冻结的是世界，不是规则。
         真实对局里玩家不可能在暂停中出刀，所以这条豁免不会漏掉任何操作。 */
      if(G.paused)return 0;
      /* 调试/门禁显式解除封锁（`G._noKnifeLock`）：门禁里"刀击链路"那组用例
         与"开夜禁刀"那组用例要能同时存在 —— 后者专门验封锁，前者验刀击本身。 */
      if(G._noKnifeLock)return 0;
      const lock=(SKSanity.KNIFE&&SKSanity.KNIFE.lockAtStart)||0;
      if(!lock)return 0;
      return Math.max(0,lock-evNow());
    }
    function knife(killer,victim){
      if(!killer||killer.knife<1)return [];
      if(!victim||!victim.alive||victim.downed)return [];
      const ang=Math.atan2(victim.y-killer.y,victim.x-killer.x);
      killer._aimAng=ang;
      /* 范围伤害（含友伤）：前方 REACH.knife 半圆（±90° + LOS）内所有存活未倒地目标一并击倒 */
      const victims=[victim];
      for(const a of G.agents){
        if(a===killer||a===victim||!a.alive||a.downed)continue;
        if(inKnifeArc(killer,a.x,a.y,SKSanity.REACH.knife))victims.push(a);
      }
      /* 危险行为先记账：即使 DEV 免伤/未造成濒死，保安也能据此反制 */
      G.pendingCrime=killer.i;
      /* 先扣刀再进 DEV 免伤分支：否则 AI 对 DEV 玩家能无限连刀，刀数永远用不掉
         （与「DEV 免伤也必须先扣子弹」同一口径） */
      killer.knife--;
      if(G.simMode&&G.simStats)G.simStats.knives++;
      /* 1.5 秒红身：让目击者一眼认出刚出刀的人（纯表现，不改变判定） */
      killer.redT=SKSanity.RED_BODY.dur;
      /* 2026-11-21 用户裁定「异形会自保」：出刀后 2.2 秒内优先脱离案发点，
         不在尸体旁边逗留（红身只有 0.5s，但站着不动照样被看清） */
      if(killer&&killer.alien){killer._escapeT=2.2;killer._escapeFrom={x:victim.x,y:victim.y};}
      setAct(killer,'stab',0.34,{ang,lunge:0.46});
      /* 只响一次：单层刀风，不再叠 70ms 后的血肉声。
         玩家音频与 AI 听觉共用 SOUND.knifeR：超出半径不播，避免全图都听到"死亡"。 */
      if(playerAudibleAt(victim.x,victim.y,SKSanity.SOUND.knifeR,true)){
        SND.knife(SND.volAt(victim.x,victim.y,0.95));
        SND.flesh(0.34);
      }
      hear(victim.x,victim.y,'knife',1.0);
      let anyHit=false;
      for(const v of victims){
        const vang=Math.atan2(v.y-killer.y,v.x-killer.x);
        if(!G.spectMode&&v===G.me&&G.dev){
          G.fx.push({type:'shield',x:v.x,y:v.y,t:0.6,dur:0.6});
          if(killer&&killer!==G.me){killer.target=null;killer.path=null;}
          toast('DEV 无敌：这一刀没有生效');
          continue;
        }
        anyHit=true;
        /* 被击倒者的第一视角（2026-11-18 用户裁定 #9：**只在视野内**认得出攻击者，
           沿用 20% 认错率）。三个顺序约束，缺一个这条机制就是死的：
           ① 必须在 `setAct(v,'hurt',...)` **之前**；
           ② 必须在 `v.downed=true` **之前**；
           ③ 只写 mind（sus / grudge），不写 known。
           玩家受害者跳过：玩家的判断由玩家自己看屏幕决定，不由引擎代写认知。 */
        if(!v.alien&&v!==G.me){
          const vx=v.x,vy=v.y;
          if(observerVisionAt(vx,vy,v.alien,agentAimAng(v),killer.x,killer.y)){
            const mis=misIdPick(v,killer.i,vx,vy,6);
            const kidx=mis?mis.i:killer.i;
            const evSelf={kind:'saw_knife_self',x:+killer.x.toFixed(1),y:+killer.y.toFixed(1),
              room:roomIdAt(killer.x,killer.y),subj:kidx,conf:1,src:'sight'};
            susAdd(v,kidx,0.01,'saw_knife_self',evSelf);
            trustCert(v,kidx,true);
            emoAdd(v,kidx,SKSanity.EMOTE.knifeVictim,'knife_victim');
            evPush(v,evSelf);
          }
        }else if(v.alien&&killer.alien&&v!==G.me){
          /* 异形被砍时若在视野内看清凶手，也立即认出对方同族身份（单人局防误杀） */
          if(observerVisionAt(v.x,v.y,v.alien,agentAimAng(v),killer.x,killer.y)){
            markMate(v,killer,'saw_knife_self');
          }
        }
        setAct(v,'hurt',0.6,{ang:vang});
        G.fx.push({type:'slash',x:v.x,y:v.y,t:0.5,dur:0.5,ang:vang,by:killer.i});
        G.fx.push({type:'blood',x:v.x,y:v.y,t:0.9,dur:0.9,ang:vang});
        v.downed=true; v.downAt=G.t;
        v.downSeq=(v.downSeq||0)+1;   /* 倒下事件编号：报告一次性按它绑定 */
        v.downX=v.x; v.downY=v.y; v.killedBy=killer.i;
        /* 异形记下自己刚放倒谁：稍后可能绕一圈再回来"发现"尸体，用会议拖时间 */
        if(killer.alien){killer._killBody=v.i;killer._killAt=evNow();killer._killDecided=false;}
        v.woundCause='knife'; v.downRoom=roomIdAt(v.x,v.y);
        v.searched=false;
        logEvent('knife',{actor:killer.i,victim:v.i,room:v.downRoom,
          x:+v.x.toFixed(1),y:+v.y.toFixed(1)});
        v.path=null; v.doing=0; v._doing=null; v._sv=null;
        witnessAlienAction(killer,v.x,v.y,6,'knife',v);
        aiHear('knife',v.x,v.y,SKSanity.SOUND.knifeR,{actor:killer,victim:v});
        screamFor(v);
        if(!G.spectMode&&v===G.me){closeCams(true);closePipePick(true);closeSabPick(true);G.sabTarget=null;toast('你被出刀击倒，濒死');}
      }
      /* 放倒即触发逃逸加速（只给异形；拖尸中不生效，见 moveSpeed 的次序） */
      if(anyHit)killRushStart(killer);
      return victims;
    }

    /* 被击倒者喊叫：公开 CC0 人声采样。
       可听半径 = SKSanity.SOUND.screamR（15 格，玩家与 AI 同一判据）。
       以前玩家侧只挡到 16 格、且 volAt 有 0.14 底音，等于"隔半张图也听得见"；
       现在超出 15 格直接不播，AI 听觉也读同一个数。 */
    function screamFor(victim){
      if(!victim)return;
      const R=SKSanity.SOUND.screamR;
      aiHear('scream',victim.x,victim.y,R,{victim:victim});
      if(victim!==G.me&&!playerAudibleAt(victim.x,victim.y,R))return;
      SND.scream(victim===G.me?0.60:SND.volAt(victim.x,victim.y,0.85));
    }

    /* 行为推断入口见上方 noticeAction：视觉写入证据 + 嫌疑分，此处不再重复实现 */

    /* 真正的死亡：尸体坐标与幽灵坐标分离 —— 幽灵可以飘走，尸体留在现场。
       驱逐没有尸体（bodyGone），刀伤/枪伤/失血都留尸。 */
    function die(a,cause,by){
      if(!a||!a.alive)return false;
      if(!G.spectMode&&a===G.me&&G.dev){toast('DEV 无敌：死亡被拦截');return false;}
      a.alive=false; a.ghost=true;
      a.deathCause=cause||'knife';
      a.deathAt=G.t;
      a.deathRoom=roomIdAt(a.x,a.y);
      a.deathX=a.x; a.deathY=a.y;
      a.killedBy=(by==null?null:by);
      a.bodyGone=(cause==='vote');
      a.bodyX=a.bodyGone?null:a.x;
      a.bodyY=a.bodyGone?null:a.y;
      a.bodyMoved=false;
      a.searched=false;
      a.downed=false; a.detained=false;
      logEvent('kill',{actor:by==null?null:by,victim:a.i,
        method:cause==='bled'?(a.woundCause||'bled'):cause,
        room:a.deathRoom,x:a.deathX,y:a.deathY,gone:!!a.bodyGone});
      /* 每次死亡重算先验（2026-11-21 用户裁定「每次死亡发生之后重算」） */
      recomputePrior();
      if(a.alien&&!G.meet&&G.t>0)checkAlienEvolution(false);
      a.path=null; a.doing=0; a._doing=null;
      a.redT=0; a.stunT=0;
      if(a.drag!=null)releaseDragBy(a,true);
      const dg=draggerOf(a);
      if(dg)releaseDragBy(dg,true);
      if(!G.spectMode&&a===G.me){
        G.drag=null;
        document.getElementById('dragtag').classList.add('hide');
        closeBodyCard();
        closeCams(true);closePipePick(true);closeSabPick(true);
        closeWheel(true);
        G.sabTarget=null;
        G.fogOn=false;
        toast('你已阵亡 · 幽灵态：穿墙、全视，仍可做自己剩下的任务（1.6×，最多 2 分）');
        SND.ghost();
        syncHud();
      }
      return true;
    }
    
    /* 领申请单（2026-11-10 交互即领）：玩家与 AI 共用同一入口，无站桩、无小游戏。 */
    function grantQual(a){
      const actor=!G.spectMode&&a===G.me;
      if(!G.designMode&&(a.qual||0)>=2){if(actor)toast('身上最多携带 2 张物资申请单，请先使用后再领取');return;}
      if(a.qualPending>0||G.designMode){
        if(!G.designMode)a.qualPending--;
        a.qual=Math.min(2,(a.qual||0)+1);
        G.fx.push({type:'qual',x:a.x,y:a.y,t:1.5,dur:1.5,n:a.qual});
        logEvent('qual',{actor:a.i,room:roomIdAt(a.x,a.y),
          x:+a.x.toFixed(1),y:+a.y.toFixed(1),n:a.qual});
        if(actor){toast('领取物资申请单 ×1 · 可去军械库/医疗间补给点兑换');pulseHud('ql');SND.qual();}
      }else if(actor)toast('没有待领取的物资申请单');
    }
    function finishDoing(a){
      const actor=!G.spectMode&&a===G.me;
      if(a._doing==='search'){
        const b=a._sv!=null?G.agents[a._sv]:null;
        a._doing=null; a._sv=null;
        G.fx.push({type:'search',x:a.x,y:a.y,t:0.5,dur:0.5});
        if(b){
          const first=!b.searched;
          b.searched=true;
          /* 玩家查看只取证；AI 仍按原逻辑自动取走自己缺的物资 */
          const got=actor?{bullet:0,medkit:0,qual:0,none:true}:lootBody(a,b);
          const bp=bodyPos(b);
          logEvent('search',{actor:a.i,victim:b.i,first:first,none:!!got.none,
            room:bp?roomIdAt(bp[0],bp[1]):null,
            x:bp?+bp[0].toFixed(1):null,y:bp?+bp[1].toFixed(1):null,
            bullet:got.bullet,medkit:got.medkit,qual:got.qual});
          if(first){
            const bi=bodyInfo(b);
            evPush(a,{kind:'search_result',x:bi.pos?bi.pos[0]:b.x,y:bi.pos?bi.pos[1]:b.y,
              room:bi.room,victim:b.i,conf:1,src:'search',body:bi});
            if(bi.moved)evPush(a,{kind:'search_body_moved',x:bi.pos?bi.pos[0]:b.x,
              y:bi.pos?bi.pos[1]:b.y,room:bi.room,victim:b.i,conf:1,src:'search',body:bi});
          }
          if(actor){openBodyCard(b);toast('已记录'+(b.alive?'伤情':'尸检')+'；需要物资请点「拿取物资」');}
          if(G.simMode&&G.simStats){
            G.simStats.searches++;
            if(a.alien)G.simStats.alienLoots++; else G.simStats.humanLoots++;
            if(!got.none){
              G.simStats.loots++;
              G.simStats.bulletsLooted+=got.bullet;
              G.simStats.medkitsLooted+=got.medkit;
              G.simStats.qualsLooted+=got.qual;
            }
          }
        }
        return;
      }
      if(a._doing==='med'){
        a._doing=null;
        if(!G.designMode&&supplyCoolLeft('med')>0){if(actor)toast('医疗包补给箱冷却中，还需 '+Math.ceil(supplyCoolLeft('med'))+' 秒');return;}
        if((a.qual||0)<1&&!G.designMode){if(actor)toast('没有物资申请单：先回中央会议室圆桌领取');return;}
        a.medkit=1;if(!G.designMode){a.qual--;if(G.supplyCD)G.supplyCD.med=SKSanity.SUPPLY.cooldown;}
        G.fx.push({type:'pickup',x:a.x,y:a.y,t:1.2,dur:1.2,item:'med'});
        setAct(a,'pickup',0.55,{});
        logEvent('supply',{actor:a.i,item:'medkit',room:roomIdAt(a.x,a.y),
          x:+a.x.toFixed(1),y:+a.y.toFixed(1),qual:a.qual});
        credBroadcast(a,'lootMedkit',a.x,a.y);   /* 目击拿医疗包：只能救人 → +10 信任 */
        if(actor){toast('拿到医疗包 · 物资申请单 -1');pulseHud('md');pulseHud('ql');SND.med();}
        return;
      }
      if(a._doing==='ammo'){
        a._doing=null;
        if(!G.designMode&&supplyCoolLeft('ammo')>0){if(actor)toast('子弹箱冷却中，还需 '+Math.ceil(supplyCoolLeft('ammo'))+' 秒');return;}
        if((a.qual||0)<1&&!G.designMode){if(actor)toast('没有物资申请单：先回中央会议室圆桌领取');return;}
        a.bullet=1;if(!G.designMode){a.qual--;if(G.supplyCD)G.supplyCD.ammo=SKSanity.SUPPLY.cooldown;}
        G.fx.push({type:'pickup',x:a.x,y:a.y,t:1.2,dur:1.2,item:'ammo'});
        setAct(a,'pickup',0.55,{});
        logEvent('supply',{actor:a.i,item:'bullet',room:roomIdAt(a.x,a.y),
          x:+a.x.toFixed(1),y:+a.y.toFixed(1),qual:a.qual});
        /* 目击拿子弹：小幅恐慌 E + 信任 −25（子弹能杀人，2026-11-21 用户裁定） */
        credBroadcast(a,'lootBullet',a.x,a.y);
        if(actor){toast('拿到子弹 · 物资申请单 -1');pulseHud('bl');pulseHud('ql');SND.ammo();}
        return;
      }
      if(a._doing==='qual'){
        a._doing=null;
        grantQual(a);
        return;
      }
      if(a._doing==='breaker'){
        a._doing=null;a._lightGo=false;a._breakerGoal=null;
        /* 当众合闸是异形的一次**演出**（risk 已吃 breakerLoss 战略损失）：
           演完进冷却、进统计。拉闸断电不走这里 —— 它不是伪装，_fakeKind 为空。 */
        if(a.alien&&a._fakeKind==='breaker'){
          a._fakeKind=null;a._fakeCD=SKSanity.DISGUISE.cooldown;
          if(G.simMode&&G.simStats)G.simStats.fakeBreaker++;
        }
        /* AI 拉闸以前只播特效不改状态（if(actor) 挡住了），这里统一走真断电 */
        pullBreaker(a);
        return;
      }
      if(a._doing==='fix'){finishFix(a);return;}
      if(a._doing==='revive'){
        const v=a._rv;
        /* 被拖拽期间救不活（2026-11-20 用户裁定）：这里不再撒手拖拽再强行救起，
           拖拽中直接作废本次读条 —— 与 startDrag 的中断循环同一条，两侧一致。 */
        if(v&&v.downed&&v.alive&&v.draggedBy==null){
          v.downed=false;v.downAt=0;v.killedBy=null;a.medkit=0;
          v.woundCause=null;v.downRoom=null;v.downX=null;v.downY=null;v.searched=false;
          G.fx.push({type:'heal',x:v.x,y:v.y,t:1.2,dur:1.2});
          setAct(v,'heal',0.7,{ang:0});
          credBroadcast(a,'revive',v.x,v.y);
          /* 2026-11-18 感恩（个人专属）：救过命这件事记在**被救者自己**心里，
             走 mind.trust，不动 cred 那条全场统一轴（用户裁定要分开）。
             玩家救人也走这一条 —— 两侧同一处代码，没有 AI 特权。 */
          {
            const g2=SKSanity.GRATITUDE.revive;
            emoAdd(v,a.i,g2.e,'gratitude');          /* 被救者的高额信任情绪 */
            credAdd(v,a.i,g2.t,'reviveSelf');        /* 额外 +30 信任分（T） */
          }
          logEvent('revive',{actor:a.i,victim:v.i,method:'medkit',room:roomIdAt(v.x,v.y),
            x:+v.x.toFixed(1),y:+v.y.toFixed(1)});
          if(actor){toast('救起 '+v.name);SND.revive();}
          if(G.stats)G.stats.medkitRevives=(G.stats.medkitRevives||0)+1;
          if(G.simMode&&G.simStats){G.simStats.revives++;G.simStats.medkitRevives++;}
        }
        a._rv=null;a._doing=null;return;
      }
      /* 任务结算：按实际修的点记账；乱序完成时把该点交换到 tIdx 槽位，
         保持 [0,tIdx) 全是已完成任务，tIdx 仍是“已完成数量” */
      a._doing=null;a.doing=0;
      /* 设计者模式：任务点只验交互与小游戏，不动 a.tasks / tIdx / G.prog。
         设计者派发的 4 个任务里通常没有他刚修的那个点，走下面的交换记账
         会把另一个任务记成完成，还会把维修进度推到 WIN_PTS 触发结算。 */
      if(G.designMode){
        const dp=a._taskPt!=null?M.points[a._taskPt]:null;
        a._taskPt=null;
        if(actor)toast('设计者模式 · 「'+(dp?dp.label:'任务点')+'」验收完成 · 不计维修进度');
        return;
      }
      const picked=a._taskPt;
      a._taskPt=null;
      let k=a.tIdx;
      if(picked!=null){
        const pi=a.tasks.indexOf(picked);
        if(pi>=a.tIdx)k=pi;
      }
      if(k!==a.tIdx){
        const cur=a.tasks[a.tIdx];
        a.tasks[a.tIdx]=a.tasks[k];
        a.tasks[k]=cur;
      }
      const p=M.points[a.tasks[a.tIdx]];
      if(!p)return;
      const v=ghostTaskPts(p);
      if(a.ghost&&(a.ghostPts||0)+v>GHOST_TASK_CAP){
        a._doing=null;a.doing=0;
        if(actor)toast('幽灵最多维修 '+GHOST_TASK_CAP+' 分的剩余任务');
        return;
      }
      /* ghostPts 是硬上限：AI 幽灵也走同一结算，玩家与 AI 都最多 GHOST_TASK_CAP 分。 */
      G.prog=Math.min(WIN_PTS,G.prog+v);
      if(a.ghost)a.ghostPts=(a.ghostPts||0)+v;
      a.tIdx++; a.progress+=v;
      if(G.pointDone)G.pointDone[a.tasks[a.tIdx-1]]=(G.playT||0);
      if(G.simMode&&G.simStats&&a.alien)G.simStats.alienTasks++;
      /* 分任务点计数：只看不干预，用来定位「某些任务点几乎没人完成」 */
      if(G.simMode&&G.simStats&&G.simStats.tasksByPoint)
        G.simStats.tasksByPoint[p.label]=(G.simStats.tasksByPoint[p.label]||0)+1;
      /* 局内统计：幽灵完成的维修任务（报告里要单列「幽灵修了几个任务」） */
      if(a.ghost&&G.stats)G.stats.ghostTasks=(G.stats.ghostTasks||0)+1;
      if(G.simMode&&G.simStats&&a.ghost)G.simStats.ghostTasks++;
      a.nTask=p.label; a.nTaskRoom=roomIdAt(a.x,a.y);
      logEvent('task',{actor:a.i,label:p.label,room:p.room,pts:v,ghost:!!a.ghost,
        x:+a.x.toFixed(1),y:+a.y.toFixed(1),prog:G.prog});
      /* 正向信任：看见别人把任务做完 → +cred（幽灵做的不算，看不见实体） */
      if(!a.ghost)credBroadcast(a,'taskDone',a.x,a.y);
      let gotQual=false;
      if(a.progress>=3&&!a._q3){a._q3=true;a.qualPending=(a.qualPending||0)+1;gotQual=true;}
      if(a.progress>=5&&!a._q5){a._q5=true;a.qualPending=(a.qualPending||0)+1;gotQual=true;}
      G.fx.push({type:'done',x:a.x,y:a.y,t:1.0,dur:1.0});
      G.fx.push({type:'spark',x:p.x,y:p.y,t:0.8,dur:0.8});
      if(gotQual&&actor){pulseHud('qp');SND.qual();}
      /* 修好配电室的「电路维修」⇒ 全船照明恢复（拉闸仍可再次断电，但再拉要 6 秒） */
      let powerFix=false;
      if(p.room==='power'&&p.label==='电路维修'&&!G.powerFixed){
        G.powerFixed=true; powerFix=true;
        if(G.lightState!==2){G.lightState=1;refreshLight();}
        const br=M.facility.find(f=>f.kind==='breaker');
        if(br)G.fx.push({type:'power',x:br.x,y:br.y,t:1.2,dur:1.2,on:true});
        hear(p.x,p.y,'power',0.9);
      }
      if(actor){
        SND.done();
        toast('完成「'+p.label+'」 +'+v+' 分'+(powerFix?' · 全船照明恢复':'')
          +(gotQual?' · 获得 1 份待领取物资申请单（回中央会议室圆桌领取）':''));
        if(powerFix)pulseHud('pwr');
      }
      /* AI 完成任务后不再原地休息，直接接下一个任务/维修。 */
    }
    
    function dawn(){
      logEvent('dawn',{prog:G.prog});
      for(const a of G.agents) if(a.downed&&a.alive) die(a,'bled',a.killedBy);
      G.t=0;
      /* 天亮：没修完的故障随夜结束一起消失，不扣分（规则只罚“夜里超时”） */
      G.dmg=[];
      G.sabTarget=null;
      if(checkWin())return;
      /* 白天会议**要回会议室**（2026-11-02 用户裁定）：
         与夜里的远程会议相反 —— 全员被刷新到中央会议室，并且**打断此前的一切任务流程**
         （清路径 / 站桩进度 / 动作 / 拖拽）。这是刻意的节奏差：夜里开会不打断，
         白天开会意味着"这一夜到此为止"。 */
      const br=M.rooms.find(r=>r.id==='bridge');
      if(br){
        for(const a of G.agents){
          if(!a.alive)continue;
          const p=randIn(br);
          a.x=p[0];a.y=p[1];
          a.path=null;a.moving=false;a.doing=0;a._doing=null;a.act=null;
          a.drag=null;a.draggedBy=null;a.target=null;
        }
        G.drag=null;
      }
      if(G.terminator){
        startNight(true);
        return;
      }
      openMeeting('day',null,null);
    }
    
    /* ---- 两台机器人 ---- */
    /* 巡逻机器人：M.facility 的 x/y 只是初始位，运行时坐标放在 G.bots。
       botTick / interact / sabotage / 绘制都读运行时坐标，否则巡逻只是画面上动、玩法不变。 */
    const BOT_SPEED=2;   /* 2026-11-20 用户裁定 1.6 → 2：机器人巡逻小幅提速 */
    /* 保安机器人：14 格 + 180° 前方扇形；隔墙不算，仍需 losWalls 视线。 */
    /* 保安机器人：2026-10-30 视野 14 → 10.5；2026-11-06 用户裁定再削到 **6 格**
       （前方 180° 半圆不变，每夜擒拿上限仍是 2 次）。SEC_USES_MAX 是唯一真源，
       判定、AI 预判、地图标签与 HUD 文案都读它。 */
    const SEC_RANGE=6, SEC_ARC=Math.PI/2, DETAIN_TIME=30, SEC_USES_MAX=2;
    function secArcOk(sec,x,y){
      if(!sec)return false;
      const b=G.bots&&G.bots.secbot;
      const ang=b&&Number.isFinite(b.ang)?b.ang:0;
      let d=Math.atan2(y-sec.y,x-sec.x)-ang;
      d=Math.atan2(Math.sin(d),Math.cos(d));
      return Math.abs(d)<=SEC_ARC;
    }
    /* AI 预判：这个位置动手会不会被保安看到（与 botTick 的判定同源） */
    function secbotWouldSee(x,y){
      if(!G||G.secbotDead||(G.secbotUses||0)>=SEC_USES_MAX)return false;
      const sec=botPos('secbot');
      if(!sec)return false;
      if(Math.hypot(x-sec.x,y-sec.y)>=SEC_RANGE)return false;
      if(!losWalls(sec.x,sec.y,x,y))return false;
      return secArcOk(sec,x,y);
    }
    function resetBots(){
      if(!G)return;
      G.bots=G.bots||{};
      for(const kind of ['medbot','secbot']){
        const f=M.facility.find(q=>q.kind===kind);
        if(!f)continue;
        const p=nearestFree(f.x,f.y);
        /* 医疗无人机不巡逻：坞位就是医疗间正中央，航点只有它自己（它靠 medbotTick
           主动飞向伤员，巡逻线已删除）；保安机器人仍按 facility.patrol 走 4 点巡逻。 */
        const pts=kind==='medbot'?[[p[0],p[1]]]:(f.patrol&&f.patrol.length?f.patrol:[[f.x,f.y]]);
        const wps=pts.map(q=>nearestFree(q[0],q[1]));
        G.bots[kind]={x:p[0],y:p[1],wp:0,ang:0,face:1,wps:wps,moving:false};
        if(kind==='medbot')G.bots[kind].home=[p[0],p[1]];
      }
      /* 拘留位固定在军械库角落：被擒者是硬控状态，不能拖着锁链跟着机器人满地图跑 */
      const sec=M.facility.find(q=>q.kind==='secbot');
      G.jailPos=sec?nearestFree(sec.x+1.7,sec.y+1.3):null;
    }
    function botPos(kind){
      const b=G&&G.bots&&G.bots[kind];
      if(b)return b;
      const f=M.facility.find(q=>q.kind===kind);
      return f?{x:f.x,y:f.y}:null;
    }
    /* 机器人地面行走（2026-11-22 裁定：机器人不再悬浮，而是沿可行走网格行走）：
       走 A* 寻路绕开墙与家具，更新 b.x/b.y/b.ang/b.face/b.moving。 */
    function botWalkTo(b,tx,ty,dt,speed){
      if(!b)return 0;
      const dDirect=Math.hypot(tx-b.x,ty-b.y);
      if(dDirect<1e-4){b.moving=false;b.path=null;return dDirect;}
      b._repathT=(b._repathT||0)-dt;
      const goal=free(tx,ty)?[tx,ty]:nearestFree(tx,ty);
      if(!b.path||!b.path.length||b._repathT<=0){
        const end=b.path&&b.path.length?b.path[b.path.length-1]:null;
        if(!end||Math.hypot(goal[0]-end[0],goal[1]-end[1])>0.6){
          b.path=astar(b.x,b.y,goal[0],goal[1])||[[goal[0],goal[1]]];
          b._repathT=0.4;
        }
      }
      let rem=speed*dt,moved=false;
      while(rem>1e-4&&b.path&&b.path.length){
        const pt=b.path[0],dx=pt[0]-b.x,dy=pt[1]-b.y,d=Math.hypot(dx,dy);
        if(d<0.08){b.path.shift();continue;}
        const step=Math.min(d,rem);
        b.x+=dx/d*step;b.y+=dy/d*step;
        b.ang=Math.atan2(dy,dx);
        if(Math.abs(dx)>0.03)b.face=dx<0?-1:1;
        rem-=step;moved=true;
        if(step>=d-1e-4)b.path.shift();
      }
      b.moving=moved;
      return Math.hypot(tx-b.x,ty-b.y);
    }
    /* 巡逻推进：2 格/秒，到点 0.35 格换下一个航点，沿地面可行走路径行进。 */
    function moveBot(b,dt,dead){
      if(!b)return;
      b.moving=false;
      if(dead||!b.wps||!b.wps.length)return;
      const w=b.wps[b.wp]||b.wps[0];
      const d=Math.hypot(w[0]-b.x,w[1]-b.y);
      if(d<0.35){ b.wp=(b.wp+1)%b.wps.length; b.path=null; return; }
      botWalkTo(b,w[0],w[1],dt,BOT_SPEED);
    }
    /* 拘留位：军械库角落（保安机器人把凶手押过去，30 秒后自动解锁） */
    function secJail(){
      /* 缓存一次即可：拘留位必须固定；原来每帧 nearestFree 会白跑 128 次循环 */
      return G&&G.jailPos?G.jailPos:null;
    }
    /* 保安捕捉：先近身追逐 → 压制 0.9 秒 → 押送到军械库角落。
       不再是“看到犯罪就瞬移锁角落”，但视频/音频仍会暴露这次抓捕。 */
    const SEC_CATCH_SPEED=7.5;
    function secCatchStart(killer,sec){
      const jail=secJail()||[sec.x,sec.y+1.6];
      G.secCatch={i:killer.i,phase:'chase',t:0,jail:[jail[0],jail[1]]};
      G.secbotUsed=true;G.secbotUses=(G.secbotUses||0)+1;G.secbotT=2.5;
      if(killer.drag!=null)releaseDragBy(killer,true);
      killer.path=null;killer.moving=false;killer.doing=0;killer._doing=null;
      G.fx.push({type:'alarm',x:sec.x,y:sec.y,t:1.4,dur:1.4});
      hear(sec.x,sec.y,'robot',1.25);
      aiHear('alarm',sec.x,sec.y,22,{});
      SND.alarm(); SND.robot();
    }
    function secCatchTick(dt,sec){
      const c=G.secCatch; if(!c)return false;
      const killer=G.agents[c.i];
      if(!killer||!killer.alive||killer.downed||G.over){G.secCatch=null;return false;}
      c.t+=dt;
      if(c.phase==='chase'){
        const d=Math.hypot(killer.x-sec.x,killer.y-sec.y);
        if(d>1.2&&c.t<7){
          botWalkTo(sec,killer.x,killer.y,dt,SEC_CATCH_SPEED);
          /* 一帧就追到（大 dt 或目标很近）时直接进入压制，不等下一帧 */
          if(Math.hypot(killer.x-sec.x,killer.y-sec.y)>1.2)return true;
        }
        if(Math.hypot(killer.x-sec.x,killer.y-sec.y)>1.2){G.secCatch=null;return false;}
        c.phase='press';c.t=0;
        killer.detained=true;killer.detainedT=DETAIN_TIME+1.2;
        killer.path=null;killer.moving=false;killer.doing=0;killer._doing=null;killer.act=null;
        c.from=[killer.x,killer.y];
        G.fx.push({type:'detain',x1:sec.x,y1:sec.y,x2:killer.x,y2:killer.y,t:1.0,dur:1.0});
        /* 被按住这一下是**公开可见**的：附近 10 格内看得见的人都记一条 saw_detain。
           远处的人只听见警报（aiHear 不传 subj → 有记录但认不出是谁，也不加嫌疑）——
           旧写法传了 subj，等于让 26 格内的人闻声就锁定被拘留者，比亲眼看见还准。 */
        (G.detainLog=G.detainLog||{})[killer.i]=G.night;
        witnessDetain(killer,killer.x,killer.y,10);
        aiHear('detain',killer.x,killer.y,26,{});
        SND.robot();
        return true;
      }
      if(c.phase==='press'){
        if(c.t<0.9)return true;
        c.phase='escort';c.t=0;c.from=[killer.x,killer.y];
        return true;
      }
      const p=Math.min(1,c.t/1.2);
      killer.x=c.from[0]+(c.jail[0]-c.from[0])*p;
      killer.y=c.from[1]+(c.jail[1]-c.from[1])*p;
      sec.x=c.jail[0]+(c.jail[0]-c.from[0])*0.06;
      sec.y=c.jail[1]+(c.jail[1]-c.from[1])*0.06;
      sec.face=killer.x<sec.x?-1:1;
      if(p>=1){
        killer.x=c.jail[0];killer.y=c.jail[1];killer.detainedT=DETAIN_TIME;
        /* 押送到位这一下同样可见（军械库角落）：只加嫌疑分、不写确证。
           和「被按住」共用 witnessDetain，同一夜同一个人只记一次，不会重复加分。 */
        witnessDetain(killer,killer.x,killer.y,8);
        aiHear('detain',killer.x,killer.y,18,{});
        logEvent('detain',{actor:null,victim:killer.i,room:roomIdAt(killer.x,killer.y),
          x:+killer.x.toFixed(1),y:+killer.y.toFixed(1)});
        G.secCatch=null;
      }
      return true;
    }
    /* 医疗无人机（2026-10-31 从「巡逻机器人 + 隔空 5 秒施救」整体重做）：
       · 不再巡逻，悬停在医疗间正中央（坞位即医疗间中心，单航点）；
       · 医疗间里出现濒死者就自己飞过去，悬停到伤员身边（MEDBOT_TOUCH_R）才开始治疗；
       · 近身治疗满 MEDBOT_HEAL_TIME 秒才真正拉起，不再是隔空读条；
       · 救完自动飞回房间正中央等下一个，不再靠巡逻线覆盖判定。 */
    const MEDBOT_HEAL_TIME=7;      /* 近身治疗时长（秒，2026-11-05 用户裁定 3 → 7） */
    const MEDBOT_COOLDOWN=20;      /* 救起后的冷却时间（秒，2026-11-22 提升至 20s） */
    const MEDBOT_REVIVE_STUN=3;    /* 被无人机救起后的禁止移动时间（秒，2026-11-05 新增） */
    const MEDBOT_TOUCH_R=1.15;     /* 行走到多近算「贴住伤员」 */
    const MEDBOT_FLY_SPEED=4.6;    /* 行走速度（格/秒） */
    /* 覆盖半径只服务对外文案与调试读数：医疗间半对角 ≈10.8 格，取 12 表示整间覆盖。
       真正的救援判定是 inMedRoom()（房间内即响应），不再用半径卡人。 */
    const MEDBOT_R=12;
    function medbotHome(){
      const b=G&&G.bots&&G.bots.medbot;
      if(b&&b.home)return b.home;
      const f=M.facility.find(q=>q.kind==='medbot');
      return f?[f.x,f.y]:[55,85.6];
    }
    function medbotFlyTo(b,tx,ty,dt,speed){
      return botWalkTo(b,tx,ty,dt,speed);
    }
    /* 返回 true = 本帧由医疗逻辑接管（回坞 / 飞向伤员 / 治疗中），不跑巡逻 */
    function medbotTick(dt,med){
      if(!med)return false;
      if(G.medbotDead||(G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft)<=0){
        G.medbotTarget=null;G.medbotT=0;G.medbotCD=0;med.healing=false;
        return false;
      }
      const home=medbotHome();
      if(G.medbotCD>0){
        G.medbotCD=Math.max(0,G.medbotCD-dt);
        G.medbotTarget=null;G.medbotT=0;med.healing=false;
        if(Math.hypot(home[0]-med.x,home[1]-med.y)>0.1)
          medbotFlyTo(med,home[0],home[1],dt,MEDBOT_FLY_SPEED*0.75);
        else med.moving=false;
        return true;
      }
      /* 目标：医疗间内的濒死者。沿用上一帧的目标，避免两名伤员之间来回换人 */
      let v=null;
      if(G.medbotTarget!=null){
        const cur=G.agents[G.medbotTarget];
        if(cur&&cur.downed&&cur.alive&&inMedRoom(cur.x,cur.y))v=cur;
        else G.medbotTarget=null;
      }
      if(!v){
        let bd=1e9;
        for(const a of G.agents){
          if(!a.downed||!a.alive||!inMedRoom(a.x,a.y))continue;
          const d=Math.hypot(a.x-med.x,a.y-med.y);
          if(d<bd){bd=d;v=a;}
        }
        if(v)G.medbotTarget=v.i;
      }
      med.healing=false;
      if(!v){
        /* 没人可救：飞回医疗间正中央悬停 */
        G.medbotT=0;
        if(Math.hypot(home[0]-med.x,home[1]-med.y)>0.1)
          medbotFlyTo(med,home[0],home[1],dt,MEDBOT_FLY_SPEED*0.75);
        else med.moving=false;
        return true;
      }
      const d=Math.hypot(v.x-med.x,v.y-med.y);
      if(d>MEDBOT_TOUCH_R){
        /* 飞向伤员：途中不计时，贴着伤员才开始治疗 */
        medbotFlyTo(med,v.x,v.y,dt,MEDBOT_FLY_SPEED);
        G.medbotT=0;
        return true;
      }
      /* 近身悬停：治疗动画走满 MEDBOT_HEAL_TIME 秒才真正拉起 */
      med.moving=false;
      med.healing=true;
      med.ang=Math.atan2(v.y-med.y,v.x-med.x);
      G.medbotT=(G.medbotT||0)+dt;
      if(G.medbotT<MEDBOT_HEAL_TIME)return true;
      v.downed=false; v.downAt=0; v.killedBy=null;
      /* 救起后短时间内站不稳：只禁移动，不禁交互/发言（2026-11-05 用户裁定 3 秒） */
      v.stunT=MEDBOT_REVIVE_STUN; v.path=null; v.moving=false;
      const dg=draggerOf(v);
      if(dg)releaseDragBy(dg,true);
      v.draggedBy=null;
      v.woundCause=null;v.downRoom=null;v.downX=null;v.downY=null;v.searched=false;
      G.medbotUsed=true;G.medbotLeft=Math.max(0,(G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft)-1);
      /* 计时与目标必须一起清零：否则救完第一个后 ticks 直接 ≥MEDBOT_HEAL_TIME，
         同一波濒死会被瞬间连带救起（门禁断言 b1.medLeft===1 && b2===0） */
      G.medbotT=0; G.medbotTarget=null; G.medbotCD=MEDBOT_COOLDOWN;
      G.fx.push({type:'healBeam',x1:med.x,y1:med.y,x2:v.x,y2:v.y,t:1.1,dur:1.1});
      G.fx.push({type:'heal',x:v.x,y:v.y,t:1.2,dur:1.2});
      setAct(v,'heal',0.7,{ang:0});
      /* 救治不对外报告（2026-10-31 用户裁定）：不给 toast、不写 envNotice ——
         以前 envNotice('revive') 会让全场活人 AI 拿到一条「医疗间有人被救活」的环境证据，
         等于把医疗无人机当成免费情报源。现在只留机器人运作声（环境音，不含受害者），
         事件流照旧记一条（复盘是只读旁路，不是对局情报）。 */
      /* P2-2（2026-11-18）：救援声改用独立类别 `medbot`，不再复用 `robot`。
         旧写法让"医疗无人机救人"和"机器人停摆/拉闸/破坏"共用同一类声纹与音效，
         玩家听到同样的滴滴声分不清是好事还是坏事；听觉证据也会被误记成
         "有人弄停了机器人"（EV_W.heard_robot）。现在声纹环走医疗绿、音效走上行三连音。 */
      hear(med.x,med.y,'medbot',1.1);
      aiHear('medbot',med.x,med.y,18);
      SND.medbot();
      logEvent('revive',{actor:null,victim:v.i,method:'medbot',room:'med',
        stun:MEDBOT_REVIVE_STUN,x:+v.x.toFixed(1),y:+v.y.toFixed(1)});
      if(G.stats)G.stats.medbotRevives=(G.stats.medbotRevives||0)+1;
      if(G.simMode&&G.simStats)G.simStats.medbotRevives++;
      /* 2026-11-18 感恩：无人机不会让人领情，但**一路把他拖进医疗间的人**会。
         被救者对拖他的人记一份个人恩情（拖完就撒手的人同样算，取拖拽者记录）。 */
      { const dg=draggerOf(v);
        if(dg&&dg!==v){const g2=SKSanity.GRATITUDE.dragToMed;
          emoAdd(v,dg.i,g2.e,'gratitude');credAdd(v,dg.i,g2.t,'dragToMedSelf');} }
      return true;
    }
    function botTick(dt){
      if(G.meet||G.over)return;
      if(!G.bots)resetBots();
      const med=botPos('medbot');
      const sec=botPos('secbot');
      if(!medbotTick(dt,med))moveBot(G.bots.medbot,dt,G.medbotDead);
      if(!G.secCatch)moveBot(G.bots.secbot,dt,G.secbotDead);
      if(G.secbotT>0)G.secbotT=Math.max(0,G.secbotT-dt);
      // 保安机器人：180° 前方扇形内行凶 ⇒ 近身压制后押送到军械库角落（30 秒）
      if(G.secCatch){
        secCatchTick(dt,sec);
      }else if(sec&&!G.secbotDead&&(G.secbotUses||0)<SEC_USES_MAX&&G.secbotT<=0&&G.pendingCrime!=null){
        const c=G.pendingCrime; G.pendingCrime=null;
        const killer=G.agents[c];
        if(killer&&Math.hypot(killer.x-sec.x,killer.y-sec.y)<SEC_RANGE&&losWalls(sec.x,sec.y,killer.x,killer.y)&&secArcOk(sec,killer.x,killer.y)){
          if(killer===G.me&&G.dev){ toast('DEV：保安机器人没有看见你'); }
          else secCatchStart(killer,sec);
        }
      }
    }

    function checkWin(){
      if(G.over)return true;
      const humans=G.agents.filter(a=>!a.alien&&a.alive).length;
      const aliens=G.agents.filter(a=>a.alien&&a.alive).length;
      if(G.prog>=WIN_PTS){ endGame(true,'维修 '+WIN_PTS+' 分达成'); return true; }
      if(aliens===0){ endGame(true,'内鬼全部出局'); return true; }
      if(humans===0){ endGame(false,'人类全灭'); return true; }
      return false;
    }
    /* 结算页的两块表（2026-11-03，调研报告 P1-4）：这局本来就把 500+ 条事件都记下来了，
       以前结束时只给一行字，玩家"谁是谁、谁投了谁、谁被谁放倒"全看不见，
       只能点进复盘——多数人不会点。这里只读 `G.agents` 与 `G.events` 渲染，不参与判定。 */
    function renderEndTables(){
      const ids=document.getElementById('e-ids'), vs=document.getElementById('e-votes');
      /* 击杀方式必须分枪/刀（2026-11-20 用户裁定）：枪致死写「枪击」，
         刀致死才写「刀击」。`bled` 是濒死拖到天亮失血，伤口来源仍记在 woundCause 上，
         所以它也要按那一刀/那一枪来写，不能笼统说成「死亡」。 */
      const killWord=a=>{
        const m=a.deathCause==='shot'?'shot':a.deathCause==='knife'?'knife':
          (a.deathCause==='bled'?(a.woundCause==='shot'?'shot':'knife'):null);
        return m==='shot'?'枪击':(m==='knife'?'刀击':null);
      };
      const fateOf=a=>a.alive?(a.downed?'濒死存活':'存活')
        :(a.deathCause==='vote'?'被驱逐':(a.deathCause==='knife'?'被刀击':
          (a.deathCause==='shot'?'被枪击':(a.deathCause==='bled'?'天亮失血':'死亡'))));
      const add=(host,cls,text)=>{
        const s=document.createElement('span');s.className='chip '+cls;s.textContent=text;
        host.appendChild(s);return s;};
      if(ids){
        ids.innerHTML='';
        for(const a of G.agents){
          const row=document.createElement('div');row.className='row';
          add(row,a.alien?'ali':'hum',tagName(a)+(a.alien?' · 内鬼':' · 人类'));
          add(row,'dead',fateOf(a)+(a.deathRoom?(' · '+(roomNameById(a.deathRoom)||a.deathRoom)):''));
          if(a.killedBy!=null&&a.killedBy!==a.i){
            const kw=killWord(a);
            add(row,'ex',(kw||'击杀')+' · '+tagName(G.agents[a.killedBy]));
          }
          ids.appendChild(row);
        }
      }
      if(vs){
        vs.innerHTML='';
        const bySeq={};
        for(const e of G.events){
          if(e.kind!=='vote')continue;
          const s=(e.seq||('夜'+e.night));
          (bySeq[s]||(bySeq[s]=[])).push(e);
        }
        const keys=Object.keys(bySeq);
        if(!keys.length)add(vs,'dead','本局没有进行到投票');
        for(const kk of keys){
          const row=document.createElement('div');row.className='row mtg';
          add(row,'','第 '+(bySeq[kk][0].night)+' 夜 · 第 '+kk+' 场投票');
          for(const e of bySeq[kk]){
            const who=G.agents[e.actor], tgt=e.target>=0?G.agents[e.target]:null;
            add(row,'',(who?who.name:'?')+(tgt?(' → '+tgt.name):' → 弃权'));
          }
          vs.appendChild(row);
        }
      }
    }
    function endGame(win,why){
      if(G.over)return;
      G.over=true; G.overWhy=why; G.overWin=!!win;
      logEvent('game_end',{win:!!win,why:why,prog:G.prog,nights:G.night});
      stopChatter();
      releaseAllDrags(true);
      closeBodyCard();
      closeCams(true);closePipePick(true);
      closeWheel(true);
      if(G.meet){ clearInterval(meetingTick); G.meet=null; document.getElementById('meet').classList.add('hide'); }
      document.getElementById('end').classList.remove('hide');
      /* 结算卡同样要给 DEV / 旁观横栏让位，否则标题被压住（T3） */
      if(!G.simMode)syncDevUi();
      document.getElementById('e-t').textContent=win?'人类胜利':'内鬼胜利';
      /* 结算摘要带上本局新增的三项统计（2026-10-31）：医疗无人机救治 / 幽灵任务 / 幽灵修故障 */
      const st=G.stats||{};
      document.getElementById('e-s').textContent=why+' · 维修 '+G.prog+'/'+WIN_PTS+' · 第 '+G.night+' 夜'
        +' · 无人机救治 '+(st.medbotRevives||0)+' 次 · 幽灵任务 '+(st.ghostTasks||0)+' 个'
        +' · 幽灵修故障 '+(st.ghostFixes||0)+' 次';
      if(win)SND.win(); else SND.lose();
      if(!G.simMode)renderEndTables();          /* 批量模拟不碰 DOM */
    }
    
    /* ---------------- 报告 / 会议 / 投票 ---------------- */
    let meetingTick=null;
    /* 同一具尸体在同一夜只能拉一次铃：第一次报告之后，那具尸体对本夜所有人失效；
       天亮进入下一夜（G.night++）后重新开放。reported 保留为布尔位供 UI 沿用，
       真正的判据是 reportNight —— 之前跨夜也锁死，等于一局只能报一次。 */
    /* 报告一次性（2026-11-03 修正）。
       旧判据只有"按夜"一层：`reported && reportNight===G.night`，
       而 startNight 会把所有 **alive** 的席位 `reported=false` —— 濒死者是活人，
       于是同一个躺着的人**每一夜都重新变成可报告**，15 个人 × 每人 2 次额度
       全可以花在同一个濒死者身上（用户报的现象）。
       现在把"报告一个还活着的人"绑定到**那一次倒下**：`downSeq` 每次倒下 +1，
       报告时记下 `reportSeq`；同一轮倒下报过就到底，被救起后再次倒下才算新发现。
       尸体的语义保持不变（按夜重报），因为会议一开始就把尸体清场了。 */
    /* 还能不能再开一场夜晚会议（2026-11-02）：本夜没开满、且当前不在会议里。
       **在消耗报告额度之前**必须先问这一句，否则额度会被一次开不起来的报告吃掉。 */
    function tryReport(){
      if(!G.me.alive||G.me.downed||G.meet||G.over)return;
      if(G.terminator){toast('终结者时刻已取消会议，请直接决战');return;}
      /* 报告距离的唯一真源是 SKSanity.MEET.reportR（R10.1）。
         2026-11-18：这里原来写死 2.4，而 AI 的两条报案路径放行到 5.8 / 2.6 格 ——
         同一个"报告"动作两边判据不同，AI 能隔空拉铃。现在两侧读同一个数。 */
      const R=SKSanity.MEET.reportR;
      let best=null,bd=R;
      for(const a of G.agents){
        const bp=bodyPos(a); if(!bp)continue;
        if(bodyReported(a))continue;
        const d=Math.hypot(bp[0]-G.me.x,bp[1]-G.me.y);
        if(d<bd){bd=d;best=a;}
      }
      if(!best){toast('附近没有可报告的发现（'+R+' 格内）—— 同一具尸体跨夜可重报，同一个还躺着的人一轮只报一次');return;}
      /* 报告是有限资源（2026-11-02）：全局 2 次 + 每夜最多 2 场会。
         先检查再消耗，避免"按了 R 但会开不起来"白掉一次额度。 */
      if((G.me.reportLeft|0)<=0){toast('报告额度已用完（全局 2 次）——只能靠别人拉铃');return;}
      if(!nightMeetLeft()){toast('本夜会议已开满 '+SKSanity.MEET.perNight+' 场，报告不了');return;}
      markBodyReported(best);
      G.me.reportLeft--; G.me.reportsUsed=(G.me.reportsUsed||0)+1;
      SND.report();
      openMeeting('night',G.me,best);
    }
    /* ---------------- 会议发言：本地上下文叙事引擎 ----------------
       没有接外部 LLM（当前工具里没有可用的模型接口）。这里不随机抽台词，
       而是把每个 AI 真实去过的房间 / 修过的任务 / 看见过的人 / 目击的凶手
       拿来组句；质疑与回应引用上一条发言，投票沿用发言里的指控。 */
    /* 消歧（2026-11-04）：本对象是会议台词排期的运行时状态，
       与 SKSanity.MEET（会议配置表）不是一回事，故改名 MEET_SCHED。 */
    /* 方案 A 第五批：会议排期 MEET_SCHED 与 stopChatter/meetLater/sayStreakOK 真源在 js/t2/decision.js。 */
    /* 会议发言的两道"人味"闸门（2026-11-03，调研报告 P1-1 / P1-2）
       ① 连说让位：同一个人连着说到第 3 句起**不再播** —— 真人局里有人连说五句时，
          其他人根本没在听，这是"会议没有主持"最刺眼的症状。系统行与玩家自己的发言不受限。
       ② 台词去重：见 pickLine —— 本局说过的句式降权，同一角色对同一目标第二次开口
          自然会换说法（而不是把同一句复读四遍）。 */
    function say(who,text,kind){
      /* 空句兜底（2026-11-20 用户报「看到某 AI 发言、内容却是空的」）：
         pickLine 在"整池都含 {r}、调用处又没给地点"时会返回空串，旧代码照样
         建了一个只有名字的 <b>，看起来就是"话被掐断"。空句不落 DOM、不进事件流、
         不计 talkN —— 当作这次没说，绝不冒一个只有名字的空行。 */
      const full=String(text==null?'':text).trim();
      if(!full){
        if(G)G.emptySayN=(G.emptySayN||0)+1;
        return;
      }
      /* 超长句在句末截断，避免从词中间切一半（"被掐断"观感的另一半来源） */
      let raw=full;
      if(raw.length>140){
        raw=raw.slice(0,140);
        const cut=Math.max(raw.lastIndexOf('。'),raw.lastIndexOf('！'),raw.lastIndexOf('？'));
        if(cut>=60)raw=raw.slice(0,cut+1);
      }
      /* 「真人玩家发言」专用通道（2026-11-19 用户报「有发言资格却静默屏蔽」）：
         玩家真身发言一律用 kind==='me'（渲染层早有 'me' 分支，见下方 className）。
         kind===true 只留给调试探针 sayAs（门禁靠它测状态总闸），二者不可混用。
         原则：**只要玩家有发言资格（sendPlayerSpeech 放行），他的话就一定出现在
         发言框**，绝不被下面任何一道"给 AI 调度用"的节流闸静默吞掉。
         玩家的节流只有输入框 2 秒冷却（见 sendPlayerSpeech / paintSayCD），且冷却期
         也有系统行提示，不静默。 */
      const isPlayer=(kind==='me');
      /* 说话资格总闸（2026-11-18 用户报的严重问题：濒死的人还在发言）。
         以前 only 各条调度各自过滤，漏一条通道就会让倒下的人开口。
         这里按"说话人当前状态"统一挡：死亡 / 濒死 / 被拘留都不能发言。
         系统行（kind==='sys'）是旁白与状态提示，不是"某人在说话"，放行。
         真人玩家（kind==='me'）由 sendPlayerSpeech 入口统一判资格并给明确提示，
         不在这里静默丢弃 —— 否则就是"输入框亮着、发出去却没影"。 */
      if(!isPlayer&&kind!=='sys'&&G&&G.agents){
        const sp0=G.agents.find(a=>a.name===who);
        if(sp0&&(!sp0.alive||sp0.downed||sp0.detained))return;
      }
      /* 玩家发言**不受**"连说上限"约束（2026-11-18 用户裁定）。
         sayStreakOK 是给 AI 调度用的节流；玩家被它拦掉时，`sendPlayerSpeech`
         后面的 `playerTalk(raw)` 已经执行 —— 结果是"AI 有反应、玩家自己看不到"。
         玩家改由输入框的 2 秒冷却显式节流（见 sendPlayerSpeech / paintSayCD）。 */
      if(!isPlayer&&kind!==true&&!sayStreakOK(who,kind))return;   /* 让位：这句当作没说（不进事件流、不进复盘） */
      const sp0=(G&&G.agents&&kind!=='sys')?G.agents.find(a=>a.name===who):null;
      /* 2026-11-08 用户裁定「压制异形发言频率」：每场异形台词**硬上限**。
         超了就静默丢弃 —— 不进事件流、不计 talkN、不推进台词去重。
         目的是保留"异形先指控"的时序优势，但不让它靠"话多"占满讨论
         （实测 4/15 人说了 51.4% 的话，开局会 70%）。
         2026-11-19：这道闸只压 AI 异形；真人玩家即便扮演异形也不受配额静默。 */
      if(!isPlayer&&sp0&&sp0.alien&&G.meet&&SKSanity.SPEECH&&SKSanity.SPEECH.alienLineCap>0){
        G.meet.alienSaid=G.meet.alienSaid||0;
        if(G.meet.alienSaid>=SKSanity.SPEECH.alienLineCap){
          G.alienMutedN=(G.alienMutedN||0)+1;
          return;
        }
        G.meet.alienSaid++;
      }
      /* 2026-11-05 G2：把「健谈」变成可观察量 —— 只记真正说出口的台词。
         sayStreakOK / 配额挡掉的句子不算（等于没说）。系统行不计入任何人。 */
      if(sp0){
        sp0.talkN=(sp0.talkN||0)+1;
        /* 2026-11-08：发言阵营分布（只统计，不改判据）。用来验证"异形不再话多"。 */
        G.speechByFaction=G.speechByFaction||{alien:0,human:0};
        G.speechByFaction[sp0.alien?'alien':'human']++;
      }
      /* 会议发言也进事件流（复盘要看“为什么投他”）；模拟局不记，避免 1000 局刷爆内存 */
      if(!SIM_RUN&&G){
        const seat=G.agents.findIndex(a=>a.name===who);
        logEvent('chat',{actor:seat>=0?seat:null,who:who,sys:kind==='sys',text:raw});
      }
      if(SIM_RUN){
        if(G.meet){G.meet.lines=G.meet.lines||[];G.meet.lines.push({who,text:raw,sys:kind==='sys'});}
        /* 2026-11-08：批量采样发言用（只有显式打开 window.__recLines 时才记，
           1000 局蒙特卡洛不受影响）。 */
        if(global.__recLines)global.__recLines.push({who:who,text:raw,sys:kind==='sys',
          alien:sp0?!!sp0.alien:null,seq:(G.meet&&G.meet.seq)||0});
        return;
      }
      const box=document.getElementById('m-say'); if(!box)return;
      const d=document.createElement('div');
      /* T8（2026-11-05）：夜会一秒一条、每条 20+ 字，玩家最容易漏掉"谁在点我"。
         纯表现层：只在整行文本里出现玩家名字时加左侧金条，不改台词、不改解析、不写 sus。 */
      const hit=kind!=='sys'&&G&&G.me&&G.me.name&&raw.indexOf(G.me.name)>=0;
      d.className='ln'+(kind===true||kind==='me'?' me':'')+(kind==='sys'?' sys':'')+(hit?' hit':'');
      const b=document.createElement('b'); b.textContent=tagByName(who);
      d.appendChild(b); d.appendChild(document.createTextNode(raw));
      /* 2026-11-08：**不再无条件滚到底**。玩家往上翻读旧发言时，新消息只提示条数；
         否则"开场定调"永远被滚出视野（实测 6 场里内容高度都是可视高度的 1.4~2.0 倍，
         且 `scrollTop===scrollHeight`，玩家看到的第一屏永远是最后几条）。 */
      const mine=(kind===true||kind==='me');
      const atBottom=box.scrollTop+box.clientHeight>=box.scrollHeight-24;
      box.appendChild(d);
      /* 自己发的消息永远跟到底（2026-11-15 修「发到一定条数后，再发就看不见」）：
         超过一屏且玩家上翻过旧发言后 atBottom 恒为 false，旧写法只挂「↓ N 条新发言」，
         玩家**自己刚发的那句**也被留在视野外。AI 台词仍不抢滚动位置，只累计条数。 */
      if(mine||atBottom)box.scrollTop=box.scrollHeight;
      if(mine)clearNewLines();
      else if(!atBottom)markNewLines();
      if(G.meet){G.meet.lines=G.meet.lines||[];G.meet.lines.push({who,text:raw,sys:kind==='sys'});}
    }
    /* 新发言提示：只在玩家没停在底部时出现；点一下跳回最新并清零。 */
    function markNewLines(){
      const btn=document.getElementById('m-new'); if(!btn)return;
      const n=(+btn.dataset.n||0)+1;
      btn.dataset.n=String(n);
      btn.textContent='↓ '+n+' 条新发言';
      btn.classList.add('on');
    }
    function clearNewLines(){
      const btn=document.getElementById('m-new'); if(!btn)return;
      btn.dataset.n='0'; btn.classList.remove('on');
    }
    function sysSay(t){ say('系统',t,'sys'); }
    function seenNames(a,opt){
      const out=[];
      for(const k in (a.nSeen||{})){
        const w=G.agents[+k];
        if(!w||w===a)continue;
        if((a.nSeen[k]||0)<3)continue;
        if(opt&&opt.aliveOnly&&(!w.alive||w.downed))continue;
        out.push(w);
      }
      return out;
    }
    /* 时间词（2026-11-02 措辞修正）：夜晚会议说"今晚"，**白天会议必须说"昨晚"** ——
       以前白天开会也一律说"今晚"，读起来像穿帮。 */
    /* 先验（2026-11-21 用户裁定「每次死亡发生之后重算」）：
       prior = 100 × 存活人类 / 存活总数。死亡结算统一走 recomputePrior()，
       旧值挪进 priorTPrev 供跨夜衰减剥离个人净分。 */
    function recomputePrior(){
      const alive=G.agents.filter(a=>a.alive);
      const n=alive.length||1;
      const h=alive.filter(a=>!a.alien).length;
      const old=(G.priorT!=null)?G.priorT:null;
      G.priorTPrev=old;
      const pnew=SKSanity.AXIS.priorPool*h/n;
      G.priorT=pnew;
      /* 2026-11-21 用户裁定「每次死亡之后重算」：先验是绝对值基线，
         重算必须**平移所有观察者的存量 T**（确证 ∓999 除外），
         否则死亡后先验从 73 涨到 100、旧 T 停在 73 —— 相当于人人都"比先验低"
         （实测异形被全员判成准-确证异形，100 局人类 100%）。 */
      if(old!=null&&Math.abs(pnew-old)>0.01){
        for(const a of G.agents){
          if(!a.mind||!a.mind.T)continue;
          for(const k in a.mind.T){
            const v=a.mind.T[k];
            if(Math.abs(v)>=SKSanity.AXIS.certFloor)continue;
            a.mind.T[k]=+(v+(pnew-old)).toFixed(1);
          }
        }
      }
      return G.priorT;
    }
    function alibiOf(a){
      /* roomId 是拆谎核对用的**机器口径**（room 是台词用的中文名）：
         saw_agent 记录里存的是舱室 id，对质时必须按 id 比，不能再拿名字去撞。 */
      if(a.alien&&a._lie)return {room:a._lie.room,roomId:a._lie.roomId||null,
        task:a._lie.task,witnesses:[],lie:true,nextTask:null};
      const seen=seenNames(a,{aliveOnly:true});
      const rid=a.nRoom||roomIdAt(a.x,a.y);
      const p=M.points[a.tasks[a.tIdx]];
      return {room:roomNameById(rid),roomId:rid,task:a.nTask||null,witnesses:seen,
        nextTask:p?p.label:null,nextRoom:p?roomNameById(roomIdAt(p.x,p.y)):null};
    }
    /* ---- 「别人在哪个舱室」的唯一诚实来源（2026-11-18 用户报的严重 bug）----
       症状：AI 会说「他昨晚在医疗间干活」「我和他在仓库碰过面」，而那次相遇根本没发生。
       根因是**槽位接错了数据线**：
         · 夜间"我见过谁"记在 `a.nSeen[人]`，那只是个次数计数，**不带地点**；
         · 而 `alibiOf(x).room` 是**说话人自己**在的位置（异形还是它编的假口供）；
         · 台词模板里的 `{r}` 一直被填成后者，于是"他在 X"其实是"我在 X"。
       只有 `mind.mem` 里的 `saw_agent` 条目真的记着「我在什么位置见到这个人」，
       所以凡是断言他人位置的句子，一律只能从这里取数；取不到就不许说位置。 */
    function seenRoomOf(a,subj){
      const mem=(a&&a.mind&&a.mind.mem)||[];
      for(let k=mem.length-1;k>=0;k--){
        const e=mem[k];
        if(!e||e.kind!=='saw_agent'||e.subj!==subj)continue;
        if(G&&G.night!=null&&e.night!=null&&e.night!==G.night)continue;
        const rid=e.room||roomIdAt(e.x,e.y);
        if(!rid||rid==='corridor'||rid==='unknown')return null;
        return roomNameById(rid);
      }
      return null;
    }
    /* 没有地点依据时，连"带 {r} 的句式"都不许抽 —— 宁可少说半句，不许臆造位置。
       （fillTpl 的兜底只会把空槽写成某个具体舱室，那是错上加错。） */
    function roomSafePool(cat,a,hasRoom){
      const tone=SKLines.toneOf(a,0);
      const p=SKLines.pool(cat,tone)||SKLines.pool(cat,'cold')||[];
      return hasRoom?p:p.filter(s=>String(s).indexOf('{r')<0);
    }
    function victimInfo(victim){
      if(!victim)return null;
      const bp=bodyPos(victim);
      const x=bp?bp[0]:(victim.deathX!=null?victim.deathX:victim.x);
      const y=bp?bp[1]:(victim.deathY!=null?victim.deathY:victim.y);
      const rid=victim.deathRoom||roomIdAt(x,y);
      return {a:victim,name:victim.name,roomId:rid,room:roomNameById(rid),
        dead:!victim.alive,
        cause:bodyWound(victim).replace(' · 仍在渗血','')};
    }
  /* 舱室中心点的直线距离 / 基础移速 = 反事实所需时间。
     走廊与门会绕路，alibiReach 里留了 2 秒余量；房间 id 查不到时返回 null（不加强）。 */
  function counterfactualReach(fromRoom,toRoom,dtSec){
    if(!fromRoom||!toRoom||fromRoom===toRoom)return null;
    const A=M.rooms.find(r=>r.id===fromRoom),B=M.rooms.find(r=>r.id===toRoom);
    if(!A||!B||!A.rect||!B.rect)return null;
    const ax=A.rect[0]+A.rect[2]/2,ay=A.rect[1]+A.rect[3]/2;
    const bx=B.rect[0]+B.rect[2]/2,by=B.rect[1]+B.rect[3]/2;
    return SKSanity.alibiReach(Math.hypot(bx-ax,by-ay),dtSec,MOVE_SPEED);
  }
    function buildMeetCtx(kind,reporter,victim){
      const vi=victimInfo(victim);
      const ctx={kind,reporter,victim,victimInfo:vi,claims:[],playerSays:[],
        playerAccuse:null,playerVote:null,playerClaimRoom:null,quick:null,frames:[],
        playerClaims:[],playerSupport:null,
        /* testimony：开会时算好、**等话真的说出口**才生效的证言（2026-11-05）。
           以前在 buildMeetCtx 里一次性写进所有听众的 sus —— 等于一开会所有人
           就同时"听完了全部发言"，投票也就没有"听完再改"这回事。
           现在只排队；谁开口（say）就发谁的；讨论结束前没说的统一补发，
           保证最终信念与旧版逐条一致，变的只是**时间点**。 */
        testimony:[],
        /* vouches：已经说出口的公开背书（与 testimony 的指控构成「证言间关系」） */
        vouches:[],
        /* lead[目标席位] = 第一个公开指控他的席位（追责机制要用"谁带的节奏"） */
        lead:{}};
      /* 尸体还热就有人来报：见过这具尸体的 AI 会想"你怎么这么快就到现场"。
         对异形是主动报告的代价，对人类是"发现得太巧"的合理怀疑。 */
      if(kind==='night'&&victim){
        const tDeath=victim.alive?(victim.downAt||0):(victim.deathAt||0);
        const age=Math.max(0,tDeath-G.t);
        ctx.quick={age:+age.toFixed(1),reporter:reporter?reporter.i:null};
        if(reporter&&reporter.alive&&age<=10){
          for(const w of G.agents){
            if(w===reporter||w.alien||!w.alive||w.downed||!w.mind)continue;
            if(!w.mind.mem.some(e=>e.kind==='saw_body'&&e.victim===victim.i))continue;
            susAdd(w,reporter.i,SKSanity.MAPPING.quickReport,'quick_report',{kind:'quick_report',x:0,y:0,room:null,t:evNow()});
          }
        }
      }
      const used=new Set(vi?[vi.roomId]:[]);
      const alienAccused=new Set();
      /* 先做一轮时间线对质（2026-11-01 修量词）：
         旧写法「∃ 一条不匹配 → 定罪」会拿 30 秒前的旧位置否定现在的口供，
         等于 AI 在用过期证据指控一个说真话的人。
         现在只比**案发时刻 ±8 秒**，且窗口内只要有一条对得上就不定罪；
         窗口内一条记录都没有（checked=0）则闭嘴。 */
      const cw=(kind==='night'&&victim&&vi)?crimeWindow(victim):null;
      const contraHit=new Set();
      for(const w of G.agents){
        if(w.alien||!w.alive||w.downed||!w.mind)continue;
        for(const a of G.agents){
          /* 2026-11-05 二组：**去掉这里的 `a.alien` 短路**。
             以前人类的口供会被听众拿案发 ±8 秒的时间线核对，异形那句
             「我昨晚在监控室」却完全不进这条判据 —— 同类口供两套判据，
             等于给谎报位置发了一张免死牌。现在同一条 checkAlibi 量词对所有人，
             异形谎报的舱室从来没在别人的 saw_agent 里出现过，一对就穿。 */
          if(a===w||!a.alive||a.downed)continue;
          const ab=alibiOf(a);
          const r=checkAlibi(w,a.i,ab.roomId,cw?cw.t0:null,cw?cw.t1:null,cw?cw.tRef:null);
          /* 诊断口径（只统计不改行为）：旧量词这一次会不会定罪 */
          if(G.simStats&&oldQuantifierWouldFire(w,a.i,ab.roomId))
            G.simStats.contradictionOld=(G.simStats.contradictionOld||0)+1;
          if(r.checked===0||r.match)continue;
          /* 2026-11-05：只有**案发舱室**的目击才算「对不上」。
             被看见在食堂并不否定「我当时在配电室」—— 他可能只是路过；
             但被看见在死者所在的舱室、而他说自己在别处，那才是真矛盾。
             这条对人类和异形是同一把尺子（以前异形根本不进这段）。 */
          if(cw&&vi&&r.evidence.room!==vi.roomId)continue;
          /* 同一场会议里，**同一个人**只吃一次口供矛盾（2026-11-02）。
             原来 n 个目击者各记 0.28，一个人被三个人看见就叠 0.84 ——
             「拆谎太准」的一半其实是重复计账。现在按目标去重，权重不降、次数不刷。 */
          if(contraHit.has(a.i))continue;
          contraHit.add(a.i);
          /* 2026-11-05 G3 · 可达性反事实：被看见在 A 舱却说在 B 舱，
             还要问「这点时间走得到吗」。走不到才把矛盾当强证据；
             走得到就只是「可能路过」，权重维持原值。 */
          const reach=counterfactualReach(r.evidence.room,ab.roomId,r.age);
          const hardReach=reach&&!reach.possible;
          if(hardReach&&G.simStats)G.simStats.reachImpossible=(G.simStats.reachImpossible||0)+1;
          /* 2026-11-21 平衡修：每夜每观察者对同一人最多记 1 条对质（why.reason 维度去重）。
             旧制 0.28×N 要两条才到 0.5 指控线；新制 15 分 × 5 个观察者 = 75 分 =
             从先验 73 直接跌穿 0 线（准-确证异形），100 局异形 0%。 */
          if(!((w.mind.why&&w.mind.why[a.i]||[]).some(x=>x.reason==='contradiction'&&x.night===G.night)))
            susAddContradiction(w,a.i,SKSanity.MAPPING.contradiction,'contradiction',r.evidence);
          /* 2026-11-08 用户裁定「落实 AI 因为证词对不上而减分的机制」：
             矛盾不能只给被质疑者加嫌疑，还要**扣说话者的可信度** ——
             听众会记着"他刚才说的位置是假的"，之后他说的话就没那么值钱。
             这条以前是死配置：`RELIA.caughtLie` 声明了，但从未被 reliaAdd 用到。
             只影响"别人信不信他"，不影响他自己信什么（known 红线不动）。 */
          reliaAdd(w,a.i,-SKSanity.RELIA.caughtLie,'caught_lie');
          G.caughtLieN=(G.caughtLieN||0)+1;
          /* 留一对「谁戳穿了谁」给会议排期用（非模拟局会说出口，模拟局只记分）。
             只留第一对：真人会议上也不会全场轮流复读同一句质疑。 */
          if(!ctx.contra)ctx.contra={w:w,a:a,seen:roomNameById(r.evidence.room),age:r.age};
        }
      }
      /* 反向洗清：如果目击者在案发时间附近在另一个舱室看见某人，
         这个人的普通嫌疑降低；自己的确证不受影响。 */
      if(kind==='night'&&victim&&vi){
        const deathEv=NIGHT-Math.max(0,victim.alive?(victim.downAt||0):(victim.deathAt||0));
        const bodyRoom=vi.roomId;
        for(const w of G.agents){
          if(w.alien||!w.alive||w.downed||!w.mind)continue;
          for(const a of G.agents){
            if(a===w||!a.alive||a.downed)continue;
            for(const e of w.mind.mem.slice(-24)){
              if(e.kind!=='saw_agent'||e.subj!==a.i||!e.room||e.night!==G.night)continue;
              if(Math.abs(e.t-deathEv)>SKSanity.ALIBI.core||e.room===bodyRoom)continue;
              susCut(w,a.i,0.25,'alibi_clear',e);
              break;
            }
          }
        }
      }
      /* ---- 信念熵（F4）：决定"这一轮我该不该点名" ----
         sus 分布的香农熵越高 = 谁都像 = 越该犹豫。只影响发言语气与
         「要不要此刻点名」，**不碰 voteAbstain**（弃权率是平衡阀）。 */
      for(const a of G.agents){
        if(!a.alive||a.downed||!a.mind)continue;
        const h=SKSanity.beliefEntropy(a.mind.sus,a.i);
        a._entropy=+h.toFixed(2);
        a._hedge=h>=SKSanity.MIND.hedgeHi;
        a._sure=h<=SKSanity.MIND.sureLo;
        if(G.simStats){
          if(a._hedge)G.simStats.hedgeAgents=(G.simStats.hedgeAgents||0)+1;
          else if(a._sure)G.simStats.sureAgents=(G.simStats.sureAgents||0)+1;
        }
      }
      /* 先发制人（2026-11-08 用户裁定）：异形可以抢在人类之前定调，
         甚至作为全场第一句话说「某人是异形」。必须先算 —— 这样
         `speakOrder` 能把它排到最前，`humanHeat` 也能把它的靶子
         当成"场上已有的声音"传给同类（定调就是为了让人跟）。 */
      ctx.opening=planFirstAccuse({kind});
      /* 表态顺序（2026-11-06 起是「人类先、异形后」；2026-11-08 用户裁定
         先发制人者例外：它排最前，其余仍按人类先、异形后）。
         这一排序只改「谁先算」，不改任何人的判据；`sort` 是稳定排序。 */
      const isOpen=x=>!!(ctx.opening&&ctx.opening.by===x);
      const speakOrder=G.agents.slice().sort((x,y)=>
        (isOpen(y)?1:0)-(isOpen(x)?1:0)||
        (x.alien?1:0)-(y.alien?1:0)||x.i-y.i);
      let humanHeat=null;   /* 人类咬人的公开热度快照，第一只异形表态时算一次 */
      for(const a of speakOrder){
        a.accuse=null;a.accuseWhy=null;a._busTarget=null;a._abstain=false;
        /* 2026-11-20：态度台账随 accuse 一起清空 —— 一场会议一份，不跨会累积 */
        a._sup=null;
        if(a.alien&&a.alive&&!a.downed&&(a!==G.me||G.spectMode)){
          /* 热度快照：只数**人类**当众咬的人。异形之间不互相传染 ——
             否则第一只踩的人等于替所有同类选靶子，四票会在同一帧里"商量好"。 */
          if(!humanHeat){
            humanHeat={};
            for(const x of G.agents){
              if(x.alien||!x.alive||x.downed||x.accuse==null)continue;
              /* 2026-11-08 优化：只数**软指控**。被人类用确证咬的人基本就是
                 真异形，跟上去等于送队友；只有"没硬证、只是怀疑"的靶子，
                 才是异形可以放大成冤案的热靶。 */
              if(x.accuseWhy&&x.accuseWhy.known)continue;
              humanHeat[x.accuse]=(humanHeat[x.accuse]||0)+1;
            }
            /* 先发制人的靶子本身就是"场上已有的声音"——定调就是为了让人跟 */
            if(ctx.opening&&ctx.opening.target!=null)
              humanHeat[ctx.opening.target]=
                (humanHeat[ctx.opening.target]||0)+SKSanity.FIRST.leadMul;
          }
          /* 先发制人者（2026-11-08）：本场第一个开口，直接把矛头指死。
             跳过 social / mislead 分支 —— 它已经有靶子了，不需要再挑。 */
          if(isOpen(a)){
            a.accuse=ctx.opening.target;
            a.accuseWhy={kind:ctx.opening.kind,room:ctx.opening.room,
              reason:'亲眼看见',solid:true,fake:true,opening:true};
            alienAccused.add(a.accuse);
            if(!ctx.lead[a.accuse])ctx.lead[a.accuse]=a.i;
            /* 用 G 上的独立计数器：真实对局没有 G.simStats，门禁要能读到 */
            G.firstAccuseN=(G.firstAccuseN||0)+1;
            continue;
          }
          // 异形 AI：整场会议只用一个假口供，避免前后矛盾；玩家异形不参与自动指控
          /* 假口供要**站得住**（2026-11-05）：优先说「我现在待的这间」——它真的在这，
             别人也见过它在这，时间线对得上；撑不住时才随口编一间没去过的。
             以前永远随机挑一间没去过的房间，等于每次会议都在赌没人看见自己，
             一旦自述进对质就必然穿帮（1000 局里异形被逐 +0.46/局）。 */
          /* 只有**本夜真的动过手**才需要编口供（2026-11-05）。
             没杀人的那夜它说真话：_lie=null，alibiOf 回落到它真实所在的舱室。
             这才是"同类口供一套判据"能成立的前提 —— 判据一样，但**行为分布**不一样：
             真人没做亏心事时不撒谎，异形也只有作案那夜才需要编。
             以前是每场会议都编一间没去过的房，等于每次都在赌没人看见自己。 */
          /* 2026-11-21 用户裁定「异形所有行为都有伪装成分、会撒谎保护自己」：
             **每晚都编一套站得住的口供**（不再只在杀人夜）——
             优先说"本夜停留最久、且不是案发舱"的那一间：
             它真的在那儿待过，目击者的记忆更容易对上，对质不成立；
             没有记录才随机挑一间没去过的。 */
          {
            const stay=a._stay||{};
            const crime={};
            for(const x of G.agents){if(x.deathRoom)crime[x.deathRoom]=1;}
            const cands=Object.entries(stay)
              .filter(([rid])=>rid!=='corridor'&&rid!=='unknown'&&!crime[rid]&&!used.has(rid))
              .sort((x,y)=>y[1]-x[1]);
            let r=cands.length?M.rooms.find(x=>x.id===cands[0][0]):null;
            if(!r){
              const rooms=M.rooms.filter(x=>!used.has(x.id)&&x.id!=='bridge');
              r=rooms.length?rooms[Math.floor(Math.random()*rooms.length)]:M.rooms[0];
            }
            used.add(r.id);
            const pts=M.points.filter(p=>roomIdAt(p.x,p.y)===r.id);
            a._lie={room:r.name,roomId:r.id,task:pts.length?pts[Math.floor(Math.random()*pts.length)].label:'配电盘'};
          }
          /* 只用自己目击推断出的队友（a.mates）做保护，不读取系统队友表；
             未识别的目标仍然可能被指控/投票，保持“同类也会被攻击”的规则。 */
          const allPool=G.agents.filter(x=>x!==a&&x.alive&&!x.downed&&!isMate(a,x.i));
          const clean=allPool.filter(x=>!x.detained);
          const pool=clean.length?clean:allPool;
          /* 顺势优先（2026-11-06）：场上已经有人咬的人，才值得跟着咬。
             没有靶子时退回原来的身份轴加权；`fresh` 只在退回分支里生效，
             避免"全场都在咬 A"的时候，异形为了不撞车去咬一个没人怀疑的人。 */
          const social=alienSocialPick(a,pool,humanHeat);
          let pick=social.i!=null?G.agents[social.i]:null;
          if(!pick){
            const fresh=pool.filter(x=>!alienAccused.has(x.i));
            pick=weightedHostileTarget(a,fresh.length?fresh:pool);
          }
          /* 2026-11-21 用户裁定「压制异形诬陷率」：不是每场都开口 ——
             普通构陷每场每人 alienAccuseRate(0.13)，被公开指控时走自保反咬(0.55)。
             这样异形的指控频率 ≈1.2 次/人/局，与人类人均 0.95 同量级（略高）。 */
          const mobOnMe=G.agents.some(x=>x&&x!==a&&x.alive&&!x.downed&&x.accuse===a.i);
          const pSpeak=mobOnMe?(SKSanity.SPEECH.alienHitBackRate||0.55)
                              :(SKSanity.SPEECH.alienAccuseRate||0.13);
          a.accuse=(pick&&Math.random()<pSpeak)?pick.i:null;
          if(a.accuse!=null){
            alienAccused.add(a.accuse);
            if(social.why==='pile'&&G.simStats)
              G.simStats.alienPileOns=(G.simStats.alienPileOns||0)+1;
          }
          /* ---- 主动诬陷（2026-11-01）----
             异形自己就是凶手，根本没看见别人出刀 —— 但它会**编一份具体证词**：
             "我看见他在<房间>出刀 / 钻管道"。以前它只是随机指一个人，听众一算就知道
             它没有依据（还会被 empty_accuse 罚）。现在给伪证，在听众眼里
             它和真目击者无法区分 —— 这是社交推理里最难拆的一手。 */
          if(a.accuse!=null&&Math.random()<SKSanity.MISLEAD.chance){
            /* 2026-11-21 用户裁定：异形**平时说软话**（时间线对不上 / 举止反常 / 听来的），
               只有被公开指控反咬、或小概率（hardLine）才说"我看见他出刀/红光"——
               硬话太招摇，而且玩家能靠"谁总说硬话"反推身份。
               机制强度不变：solid 仍为 true（不因话软而降级）。 */
            /* 被指控反咬时**更可能**说硬话（自保要强硬），但不是必定 ——
               100% 会让"只要被咬就一定说看见出刀"成为可识别特征。 */
            const hard=(mobOnMe&&Math.random()<0.75)||
              Math.random()<(SKSanity.MISLEAD.hardLine||0.15);
            if(hard){
              const rs=M.rooms.filter(x=>x.id!=='bridge');
              const rr=rs.length?rs[Math.floor(Math.random()*rs.length)]:M.rooms[0];
              /* 2026-11-21 用户裁定：异形也会说「被刀认凶」——它没挨刀也能这么讲，
                 撒谎本来就是它的能力；硬话池按人类分布配比（出刀/红光/管道/破坏/
                 开枪/被刀），玩家无法靠"它说不出被刀"反推。 */
              const hardPool=['saw_knife','saw_red','saw_pipe','saw_sabotage',
                'saw_shot','saw_knife_self','saw_knife_self'];
              const k2=hardPool[Math.floor(Math.random()*hardPool.length)];
              a.accuseWhy={kind:k2,room:rr.name,reason:'亲眼看见',solid:true,fake:true};
            }else{
              const soft=['sus_high','quick_report','heard_frame','near_body','heard_claim'];
              const k=soft[Math.floor(Math.random()*soft.length)];
              a.accuseWhy={kind:k,room:null,
                reason:(k==='heard_frame'?'听人说的':(k==='quick_report'?'报案时就觉得不对':'举止反常')),
                solid:true,fake:true,soft:true};
            }
          }
          /* 2026-11-21 用户裁定「压制异形抢领导能力」：只有小概率成为带头者 ——
             异形的指控大概率"混在对话里"（只贡献 heard_frame 声势），
             不当 lead，翻牌追责也就不会落在它头上（改由真正带头的人类承担）。
             先发制人分支不在此限（那是专门的"小概率抢第一句"通道）。 */
          if(a.accuse!=null&&a.accuseWhy&&a.accuseWhy.solid&&!ctx.lead[a.accuse]&&
            Math.random()<(SKSanity.SPEECH.alienLeadRate||0.12))
            ctx.lead[a.accuse]=a.i;
        }else{
          /* 人类：确证优先（见过出刀/钻管道/破坏/红身）→ 准-确证 → 目击凶手 → 嫌疑分 */
          const kn=bestKnownTarget(a);
          const afRaw=bestAlmostTarget(a);
          const al=(!kn&&afRaw&&hostileTo(a,afRaw))?afRaw:null;
          let si=kn?kn.i:(a.suspect!=null?a.suspect:null);
          /* 明牌人类队友不再点名（2026-11-20）：旧 suspect 必须在这里失效 */
          if(si!=null&&!a.alien&&a.mind&&a.mind.knownHuman&&a.mind.knownHuman[si])si=null;
          if(si==null&&al)si=al.i;
          if(si==null){const bs=bestSusTarget(a,SKSanity.SPEECH.humanAccuseSus);if(bs)si=bs.i;}
          /* 正向信任（2026-11-01）：手上没有确证时，一个长期在干正经事的人
             不该被一点嫌疑推上审判台。cred 越高越不会被咬 —— 这就是洗白的兑现口。
             2026-11-01 加 almost.friend：装够几夜的异形在这里能真的挡掉一次点名。
             2026-11-20 用户裁定「人类指控欲望太弱」：**自己亲眼看见的 `suspect` 不吃名声护盾** ——
             "我亲眼看见他拖尸/拉闸，他平时再像好人，我也得点名"；护盾只挡传闻与弱嫌疑。
             `known` / `almost` 的既有分支不动。 */
          /* 2026-11-21 用户第三批裁定：护盾并入 T —— 信任盈余到准-确证人类线
             （T−prior ≥ 200，即 T=200 封顶态）才免于点名；其余按 beliefOf 正常评估 */
          if(si!=null&&!kn&&si!==a.suspect&&
            (a.mind.T||{})[si]!=null&&(a.mind.T||{})[si]>=SKSanity.AXIS.cap)si=null;
          if(si!=null&&!kn&&almostFriendOf(a,si)&&Math.random()<SKSanity.ALMOST.friendShieldAdd)si=null;
          /* 熵（F4）：局面糊成一团时先别点名，只表个态 —— 真人这时会说"我还没看清"。
             **不动弃权率**：弃权率是平衡阀，这里只影响「要不要此刻点名」。 */
          if(si!=null&&!kn&&a._hedge&&si!==(al?al.i:null))si=null;
          const s=si!=null?G.agents[si]:null;
          if(s&&s!==a&&s.alive&&!s.downed){
            a.accuse=si;
            a.accuseWhy=kn?{kind:kn.known.kind,room:kn.known.room||null,
              reason:'确证异形',known:true,solid:true}:
              (al&&si===al.i?{kind:'almost',room:null,reason:'基本确定',almost:true,solid:true}:
              (evidenceReason(a,si)||(a.suspect!=null?
                {kind:'saw_alien',room:null,reason:'亲眼目击',solid:true}:
                /* 2026-11-21 用户裁定「人类也会用软指控」：凭弱嫌疑点名时给一句
                   软话（举止反常 / 时间线对不上），不再留空 accuseWhy 被当成哑口。 */
                {kind:'sus_high',room:null,reason:'举止反常',solid:false,soft:true})));
            /* evidenceReason 是"真看见/真取证"，返回的对象默认也算硬证词。
               2026-11-21 修左右脑互搏：**反证不算目击**。contradiction 这类
               推断型 why 条目（kind 从记忆证据借来 saw_agent）不再自动升 solid ——
               它是"他的口供跟我看见的对不上"，不是"我看见他动手"。
               以前它会混进 pubSolidAccusers，被当成"确证证人"：
               玩家构陷一句被听众记忆拆穿的假话时，knownW 命中 → 拆谎分支被跳过，
               假话照旧记成 heard_claim，等于帮玩家作弊。 */
            if(a.accuseWhy&&a.accuseWhy.solid==null)
              a.accuseWhy.solid=!!(typeof a.accuseWhy.reason==='string'&&
                a.accuseWhy.reason.indexOf('saw_')===0);
            /* 只有"有依据"的指控才算带节奏；纯情绪指控不进 lead（否则追责会误伤） */
            if(a.accuseWhy&&a.accuseWhy.solid&&!ctx.lead[a.accuse])ctx.lead[a.accuse]=a.i;
          }
        }
      }
      /* 先发制人的附议者（2026-11-08）：与主 liar 咬同一个人，制造声势。
         这里只统一"票型"（accuse）；传闻证据在台词说出口时才写，
         与"说出口才算数"的既有口径一致。 */
      if(ctx.opening&&ctx.opening.by&&ctx.opening.allies.length){
        for(const x of ctx.opening.allies){
          if(!x.alive||x.downed)continue;
          x.accuse=ctx.opening.target;
          x.accuseWhy={kind:ctx.opening.kind,room:null,reason:'协同附议',
            fake:true,opening:true};
          /* 附议者同样不抢 lead（2026-11-21：异形只加声势，不当带头） */
          if(x.alien)continue;
          if(!ctx.lead[ctx.opening.target])ctx.lead[ctx.opening.target]=x.i;
        }
      }
      /* 指控阵营分布（2026-11-20 只统计、不改判据）：用来验证"人类是不是只剩异形在指控"。
         统计口径 = 本场会议里每一个真的带靶子的人，含先发制人与附议。 */
      for(const x of G.agents){
        if(!x.alive||x.downed||x.accuse==null)continue;
        /* 2026-11-21：异形记住「谁公开指过我」—— 这是当着所有人面发生的事，
           写进私有 _accusedBy 供下夜灭口（不读心，不写 T/E）。 */
        if(!x.alien){
          for(const y of G.agents){
            if(y&&y.alien&&y.alive&&y!==x){ y._accusedBy=y._accusedBy||{}; y._accusedBy[x.i]=G.night; }
          }
        }
        if(x.alien)G.accuseAlienN=(G.accuseAlienN||0)+1;
        else G.accuseHumanN=(G.accuseHumanN||0)+1;
        /* 语言分布审计（2026-11-21）：按阵营统计指控用的"话术 kind"，
           用来验证玩家不能靠"谁总说硬话"反推身份。 */
        {
          const K=(x.accuseWhy&&x.accuseWhy.kind)||'none';
          G.kindByFaction=G.kindByFaction||{};
          const kk=(x.alien?'A:':'H:')+K;
          G.kindByFaction[kk]=(G.kindByFaction[kk]||0)+1;
        }
      }
      /* 互斥证词（2026-11-03，调研报告 P1-5）：A 咬 B「亲眼看见」、B 同时咬 A「亲眼看见」
         —— 两条硬证词**逻辑上不可能同时为真**（真目击只有可能是其中一条，另一条是伪证）。
         旧实现把两边都当成"独立指控者"去乘共证加成（corrobMul），等于让一场对咬
         自动攒出两票"证据汇合"。现在：
           ① 互咬双方都**不吃共证加成**（coMul 归 1）—— 他的证词是被对抗的，不是被 corroborated 的；
           ② 系统当众点破一次（每场会议最多一句），让玩家看得见这个僵局；
           ③ **不新增任何 sus 数值** —— 谁对谁错仍然由各自的 known / 时间线去判。 */
      const vsPair={};
      for(const x of G.agents){
        if(!x.alive||x.downed||x.accuse==null)continue;
        const y=G.agents[x.accuse];
        if(!y||y===x||!y.alive||y.accuse!==x.i)continue;
        const k=Math.min(x.i,y.i)+'-'+Math.max(x.i,y.i);
        vsPair[k]=(vsPair[k]||0)+1;
      }
      const vsList=Object.keys(vsPair).map(k=>k.split('-').map(Number));
      if(vsList.length){
        const p=vsList[0];
        sysSay(nameOf(p[0])+' 和 '+nameOf(p[1])+' 互相指认亲眼看见对方动手'+
          (vsList.length>1?('，这样的对咬本场有 '+vsList.length+' 对'):'')+
          '—— 两条硬证词最多只有一条是真的。');
        if(G.simMode&&G.simStats)G.simStats.mutualFrames=(G.simStats.mutualFrames||0)+vsList.length;
      }
      /* 零证据指控会损耗发言者可信度：人类听众给空口指控者记一笔小嫌疑 */
      for(const w of G.agents){
        if(w.alien||!w.alive||w.downed||!w.mind)continue;
        for(const a of G.agents){
          if(a===w||!a.alive||a.downed||a.accuse==null)continue;
          const noEvidence=!a.accuseWhy&&a.suspect==null&&!bestKnownTarget(a)&&!topSus(a,0.5);
          if(noEvidence){
            const ev={kind:'empty_accuse',x:0,y:0,room:null,conf:0.25,src:'speech',subj:a.accuse};
            ctx.testimony.push({li:w.i,by:a.i,tgt:a.i,wgt:0.05,reason:'empty_accuse',ev});
          }else if(a.accuse!==w.i&&!(w.mind.known&&w.mind.known[a.accuse])){
            /* ---- 证言通道（2026-11-01 接线）----
               有依据的公开指控会**真的改变听众的判断**，而不是只当台词播出去。
               在此之前，AI 之间的指控对别人的 sus 一点影响都没有（17 个 susAdd 调用点
               里没有一条是 heard_accuse）—— 结果是"我确定 05 是异形"只是说说，
               目击者只有自己那一票，旧版 3 票门槛全靠运气。
               权重 = 基础 0.14 × 听众对**说话者**的能力信誉倍率（1.0~1.6）。
               注意：这里加权的是「说话者有多可信」，不是「被指控者信誉多高」；
               被指控者的 cred 已经在上面拦过一道（accuseShieldAt）。
               **只写 sus，绝不写 known** —— 证言不是亲眼所见，这条红线不能破。 */
            /* 分级权重（2026-11-01 实测标定）：
               一开始统一给 0.14，人类胜率从 50.3% 直接飙到 76.3% —— 因为
               绝大多数指控都是"我觉得他可疑"，不是"我亲眼看见"，一律给满权重
               等于把嫌疑分变成了传染。现在只有**确证级**证言给 0.12，
               其余按传闻给 0.045（约 1/3），传得动但传不疯。 */
            const solid=!!(a.accuseWhy&&a.accuseWhy.solid);
            const trust=credOf(w,a.i);
            /* ---- 说服力侧的三条（2026-11-01，幅度刻意压小）----
               ① 被公开指控过的人，证言分量打折 —— **只影响别人信不信他，
                  绝不影响他自己信什么**（`known` 那条红线不动）。
               ② 共证加成：同一目标有两个以上独立指控者时，第二个起加权
                  （MIDA 的"证据汇合"：多个独立来源指向同一人才更可信）。
               ③ 只写 sus，绝不写 known。 */
            const mud=SKSanity.TESTIFY;
            const dirty=(w.mind&&w.mind.sus&&(w.mind.sus[a.i]||0)>=mud.dirtySus)
              ? mud.dirtyMul : 1;
            const co=(ctx.__co||(ctx.__co={}));
            co[a.accuse]=(co[a.accuse]||0)+1;
            /* 互咬的双方不吃共证加成（见上面 vsPair 的注释）：对抗中的证词不是"汇合" */
            const vsKey=a.i<a.accuse?(a.i+'-'+a.accuse):(a.accuse+'-'+a.i);
            const coMul=(!vsPair[vsKey]&&co[a.accuse]>=2)?mud.corrobMul:1;
            /* F1：再乘说话者的**证言可信度**（0.5~1.5 倍）。
               「上次是他带头投错了人」会真的让他这次说话没那么值钱。 */
            const relia=SKSanity.reliaMul(reliaOf(w,a.i));
            const wgt=(solid?0.020:0.006)*SKSanity.credTestimony(trust*SKSanity.AXIS.cap)*dirty*coMul*relia;
            const ev={kind:'heard_accuse',x:0,y:0,
              room:a.accuseWhy?a.accuseWhy.room:null,conf:0.6,src:'speech',subj:a.accuse,
              by:a.i};
            ctx.testimony.push({li:w.i,by:a.i,tgt:a.accuse,wgt,reason:'heard_accuse',ev});
          }
        }
      }
      /* ---- 在场反驳 presence_deny（F3，2026-11-01）----
         比「你在别处」更硬也更像人的反驳：「我当时就在配电室，我没看见他」。
         三条严格条件，避免「没看见」变成万能反驳：
           ① 证人的指控**指向某个具体舱室**（accuseWhy.room 且算硬证词）；
           ② 我在**同一时间窗**内确实在那个舱室（我用 ox/oy 记下自己当时的位置）；
           ③ 那个舱室是**亮房**（亮房整间可见，看不见 = 确实不在）；暗房/走廊不适用。
         权重 0.16 < 正面矛盾 0.28 —— "没看见"是弱证据。 */
      if(kind!=='pre'){
        const win=claimWindow(null);
        for(const w of G.agents){
          if(w.alien||!w.alive||w.downed||!w.mind)continue;
          for(const a of G.agents){
            if(a===w||!a.alive||a.downed||a.accuse==null)continue;
            const why=a.accuseWhy;
            if(!why||!why.room||!why.solid)continue;
            const rid=roomIdOfName(why.room);
            if(!rid||rid==='corridor'||rid==='unknown')continue;
            if(!G.lit[rid])continue;
            const tgt=a.accuse;
            if(w.mind.known&&w.mind.known[tgt])continue;
            let inRoom=false,sawTgt=false;
            for(const e of w.mind.mem){
              if(e.kind!=='saw_agent'||e.night!==G.night)continue;
              if(e.t<win.t0||e.t>win.t1)continue;
              if(e.subj===tgt)sawTgt=true;
              if(e.lit&&e.ox!=null&&roomIdAt(e.ox,e.oy)===rid)inRoom=true;
            }
            if(!inRoom||sawTgt)continue;
            susAdd(w,a.i,SKSanity.MAPPING.presenceDeny,'presence_deny',
              {kind:'presence_deny',x:0,y:0,room:rid,conf:0.5,src:'speech',subj:a.i});
            w._presenceDeny={by:a.i,room:rid};
            if(G.simStats)G.simStats.presenceDeny=(G.simStats.presenceDeny||0)+1;
            break;
          }
        }
      }
      /* ---- 沉默也是线索（F5，2026-11-01）----
         真人局里"他整场一句话没说"本身就是线索。边界：
         · 上限 0.10，且**永远不够格升级成准-确证**（silent 在 evalAlmost 里被排除）；
         · 只有**平时真说过话**的人沉默才可疑（talkN 可观察，不读性格轴）；
         · 玩家席位不算（玩家不打字不等于沉默）。 */
      for(const a of G.agents){
        if(a.alien||!a.alive||a.downed||!a.mind)continue;
        if(a===G.me&&!G.spectMode)continue;
        if(a.accuse!=null||a.accuseWhy)continue;
        if(G.agents.some(x=>x.alive&&x.accuse===a.i))continue;
        const talkN=a.talkN||0;
        if(talkN<SKSanity.MIND.silentTalkMin)continue;
        const wgt=SKSanity.MIND.silentSus*
          (1+SKSanity.MIND.silentTalkMul*Math.min(1,talkN/SKSanity.MIND.silentTalkN));
        for(const w of G.agents){
          if(w===a||w.alien||!w.alive||w.downed||!w.mind)continue;
          /* 2026-11-02：从"只对白纸生效"放宽到"最多一条旧疑点"。
             不放宽的时候沉默几乎没有重量（14 次/局全打在白纸上）；
             完全放开又会让「跨夜存量 + 今天话少」凑成没有新证据的指控（实测误逐翻倍）。
             取中间：已经有两条以上疑点的人不再加沉默分 —— 沉默只负责"从 0 到 1"。 */
          if(((w.mind.why||{})[a.i]||[]).length>1)continue;
          if(!((w.mind.why&&w.mind.why[a.i]||[]).some(x=>x.reason==='silent'&&x.night===G.night)))
          susAdd(w,a.i,SKSanity.MAPPING.silent,'silent',
            {kind:'silent',x:0,y:0,room:null,conf:0.4,src:'speech',subj:a.i});
        }
        if(G.simStats)G.simStats.silentSus=(G.simStats.silentSus||0)+1;
      }
      /* 共同指控同一人 → 彼此更信任（2026-11-01）。
         这是"讨论影响关系"的最小闭环：一起咬过谁，之后就更愿意待在一起。 */
      {
        const accBy={};
        for(const a of G.agents){
          if(!a.alive||a.downed||a.accuse==null)continue;
          (accBy[a.accuse]=accBy[a.accuse]||[]).push(a.i);
        }
        for(const t in accBy){
          const list=accBy[t];
          if(list.length<2)continue;
          for(const i of list)for(const j of list)
            if(i!==j)warmAdd(G.agents[i],j,SKSanity.WARM.coAccuse);
        }
      }
      return ctx;
    }
    /* ---- 领袖指令（2026-11-01）----
       本局如果有领袖，让他当众下 1~2 条安排：给全队派活、或者点名让谁去哪。
       **不区分阵营** —— 可能是人类在组织，也可能是异形在把大家往错的方向带。
       效果刻意做轻：听众对领袖 +0.06 warm（之后空闲会愿意跟着他走），
       被点名的人只 +0.02 嫌疑（远低于一次真实指控）。 */
    function scheduleLeaderOrders(push){
      if(!push||G.leader==null)return;
      const L=G.agents[G.leader];
      if(!L||!L.alive||L.downed)return;
      const S=SKSanity.LEADER;
      const nOrders=(S.maxOrders>1&&Math.random()<0.4)?2:1;
      for(let k=0;k<nOrders;k++){
        const rm=M.rooms[Math.floor(Math.random()*M.rooms.length)];
        const pool=G.agents.filter(x=>x!==L&&x.alive&&!x.downed);
        const tgt=pool.length?pool[Math.floor(Math.random()*pool.length)]:null;
        push(()=>say(L.name,flavor(L,'leader',{r:rm.name,t:tgt?tgt.name:'大家'})));
        if(G.simMode&&G.simStats)G.simStats.orders=(G.simStats.orders||0)+1;
        /* 当众指派 ⇒ 写进被点名者的"待办"（aiHuman 挑下一个任务时决定是否照办）。
           只在**本夜**有效：天亮重排，不留跨夜的隐性命令。 */
        if(tgt&&tgt.mind)tgt.mind.order={room:rm.id,night:G.night,by:L.i};
        /* 接牌当众也可以推（2026-11-03）：用**与夜里同一套判据**预估他会不会去，
           预估不去就当场说一句"我去不了"。这样"号召力弱"是能被听见的事实，
           而不是只有散会后的行为差异。纯台词，不改任何判定。 */
        if(tgt&&!tgt.alien&&tgt.mind){
          const od=tgt.mind.order;
          const idx=tgt.tasks.findIndex((t,ix)=>ix>=tgt.tIdx&&M.points[t].room===od.room);
          const obeyP=(G.leaderCharisma||0)*obeyTrustMul(tgt,L.i);
          const willObey=idx===tgt.tIdx||(idx>tgt.tIdx&&Math.random()<obeyP);
          if(!willObey&&Math.random()<SKSanity.LEADER.refuseSpeakP)
            push(()=>say(tgt.name,flavor(tgt,'leader_refuse',
              {r:rm.name,k:(M.points[tgt.tasks[tgt.tIdx]]||{}).label||'任务'})));
        }
        for(const w of G.agents){
          if(w===L||!w.alive||w.downed||!w.mind)continue;
          warmAdd(w,L.i,S.warmGain);
          /* 2026-11-03：不再给"被点名的人"记嫌疑 —— 被分配任务是干活，不是作案。
             要付出代价的应该是**口头应下却没去**的人（见 aiHuman 的服从分支）。 */
        }
      }
    }
    /* 语料选择：按席位 / 夜数 / 会议轮次轮换，避免所有 AI 说同一句 */
    /* ---- 台词选择（2026-11-01 重写）----
       旧版是**确定性索引**：同一席位 + 同一夜 + 同一 salt → 每一局都念同一句，
       15 个人一个声音。这是"AI 不像人"最直接的来源。
       现在：
         · arr 传**字符串** → 去 SKLines 语料库里按「性格 × 情绪档」取（见 js/data/lines.js）；
         · arr 传**数组**   → 老调用点照旧可用，但改成等概率随机；
         · 占位符 {n}{t}{r}{k} 在这里统一替换。
       注意：随机用的是 Math.random，而蒙特卡洛会把它换成 simRng(seed)，
       所以 1000 局同 seed 依然逐局可复现 —— 这条不能破。 */
    /* 模板渲染：先展开 `{a|b|c}` 交替槽，再替换具名槽。
       顺序不能反 —— 交替槽里也可能带具名槽（`{刚才|{when}}`）。
       `{when}` 走 whenWord()（刚才 / 十几秒前 / 半分钟前，新鲜度口径与拆谎一致），
       `{prev}` 指"上一场会议"，`{why}` 用调用方塞进 ctx 的证据短语。 */
    function fillTpl(a,s,ctx){
      const c=ctx||{};
      let out=String(s);
      for(let i=0;i<8;i++){
        const before=out;
        out=out.replace(/\{([^{}]*\|[^{}]*)\}/g,(all,body)=>{
          const parts=body.split('|');
          return parts[Math.floor(Math.random()*parts.length)];
        });
        if(before===out)break;
      }
      return out
        .replace(/\{n\}/g,a&&a.name?a.name:'')
        .replace(/\{t\}/g,c.t||'他')
        .replace(/\{r\}/g,c.r||'走廊')
        .replace(/\{r2\}/g,c.r2||'现场')
        .replace(/\{u\}/g,c.u||(G&&G.me?G.me.name:'他'))
        .replace(/\{k\}/g,c.k||'任务')
        .replace(/\{when\}/g,c.when||whenWord())
        .replace(/\{prev\}/g,c.prev||'上一轮')
        .replace(/\{why\}/g,c.why||'他的说法对不上');
    }
    function pickLine(a,arr,salt,ctx){
      let pool=arr;
      if(typeof arr==='string'){
        const cat=arr;
        const tone=SKLines.toneOf(a,(ctx&&ctx.bias)||0);
        pool=SKLines.pool(cat,tone)||SKLines.pool(cat,'cold')||[];
        /* 组合式模板（2026-11-03 语料工程）：这一类若有 `{a|b}` 多槽行，三成时候从
           组合池取。行数不变但**成品句空间是乘出来的**，这是"十局不腻"的主杠杆。
           去重仍然按模板计（`G.lineUsed`），所以同一条组合模板不会被连抽四遍。 */
        const combo=SKLines.pool(cat,'combo');
        if(combo&&combo.length&&Math.random()<0.3)pool=combo;
      }
      if(!pool||!pool.length)return '';
      /* 没有地点依据时，含 `{r}` 的句子**整句不选**（2026-11-18 P2-3）。
         以前靠 `fillTpl` 兜底填 '走廊'，等于让 AI 凭空说出一个具体舱室 ——
         "我没去过那儿"和"我看见他在那儿"在会议里是两种证据，不能靠缺省值伪造。
         过滤放在选句层而不是渲染层：宁可不说话，也不说假地点。 */
      if(!(ctx&&ctx.r))pool=pool.filter(s=>String(s).indexOf('{r}')<0);
      if(!pool.length)return '';
      /* 本局降权（2026-11-03 调研报告 P1-2）：同一句模板说得越多，权重越低 ——
       `1/(1+3n)`，最多重挑 3 次。真人不会在一局里把同一句话复读四遍，
       同一角色对同一目标第二次开口因此自然会换句式。
       去重记在 `G.lineUsed`（整局，不跨局），键是**模板本身**，占位符还没填，
       所以判的是"句式重复"而不是"整句字符串重复"——那才是玩家真正会察觉的东西。 */
      const used=(G.lineUsed||(G.lineUsed={}));
      /* 2026-11-08：**同人同场硬去重** —— 同一个角色在一场会议里不重复同一句式。
         实测 M3 里银翼连用两次「X 你改口了，上次你报的是 Y」，只换名字，一眼假。
         `_lineUsedMeet` 在每次 openMeeting 时清空。 */
      const mine=(a._lineUsedMeet||(a._lineUsedMeet={}));
      let raw='',pickIdx=0,fallback=null;
      for(let tries=0;tries<6;tries++){
        pickIdx=Math.floor(Math.random()*pool.length);
        const cand=pool[pickIdx], n=used[cand]||0;
        if(mine[cand]){ if(!fallback)fallback=cand; continue; }
        if(n===0||Math.random()<1/(1+3*n)){raw=cand;break;}
        if(!fallback)fallback=cand;
      }
      if(!raw)raw=fallback||pool[pickIdx]||pool[0];
      mine[raw]=1;
      const n0=used[raw]||0;
      used[raw]=n0+1;
      if(n0>0&&G.simMode&&G.simStats)G.simStats.lineDups=(G.simStats.lineDups||0)+1;
      return fillTpl(a,raw,ctx);
    }
    /* 从语料库直接取一句（不需要旧数组兜底的场景用这个） */
    function flavor(a,cat,ctx){ return pickLine(a,cat,0,ctx); }
    /* ---------------- 公开态度互斥（2026-11-20 用户裁定） ----------------
       用户现场：「修复一下 AI 说话左右脑互搏的行为，尽量不要让 AI 在一轮夜晚对话中
       表现出支持和指控两种态度。」
       成因：**支持**（背书 / 替人辩护）与**指控**（点名 / 跟票 / 收尾投票）是两条
       互不相干的通道，各自只查自己那一侧的条件。于是同一个人可以刚说完
       「先别投他，他昨晚就在仓库干活」，下一句又跟着点名他 —— 玩家看到的是
       一张嘴两副脑子。2026-11-18 只在 `pushEndorse` 补过一条「已指控的人不再背书」，
       但辩护、跟票、收尾三处都没接上，所以病还在。
       这里给每场会议立一份**态度台账**（`a._sup`，随 `a.accuse` 一起在
       buildMeetCtx 里清空）：谁对谁公开支持过就记一笔，此后同一目标的指控一律
       不开口；反过来，已经指控了谁，就不再支持他。
       只记账与拦截，**不改任何判据、权重与语料**；也没有新增概率。 */
    function stanceMark(a,tgt){
      if(!a||tgt==null)return;
      a._sup=a._sup||{};
      a._sup[tgt]=1;
    }
    function stanceSaidSupport(a,tgt){
      return !!(a&&a._sup&&tgt!=null&&a._sup[tgt]);
    }
    /* 被拦下的"反口"人次 —— 每次「某人本来要支持/指控某个自己已经持相反态度的目标」
       被挡下一次就记一笔。它统计的是**候选决策**，不是最终台词数：
       一场会议里同一个人可能被挡多次（背书 / 辩护 / 跟票 / 收尾各查一遍）。
       真实对局看 G.stanceBlockN，模拟局另记一份给蒙特卡洛。 */
    function stanceBlock(){
      G.stanceBlockN=(G.stanceBlockN||0)+1;
      if(G.simMode&&G.simStats)G.simStats.stanceBlocks=(G.simStats.stanceBlocks||0)+1;
    }
    /* 支持前的闸：已经指控他 → 不许支持；已经支持过 → 不再重复背书 */
    function canSupport(a,tgt){
      if(!a||tgt==null)return false;
      if(a.i===tgt)return false;
      if(a.accuse!=null&&a.accuse===tgt){stanceBlock();return false;}
      if(stanceSaidSupport(a,tgt))return false;
      return true;
    }
    /* 指控前的闸：已经公开支持过他 → 不许反口 */
    function canAccuseStance(a,tgt){
      if(!a||tgt==null)return false;
      if(stanceSaidSupport(a,tgt)){stanceBlock();return false;}
      return true;
    }
    /* 软约束（用户说的「尽量不要」）：优先让本场还没表态的人去当支持者 ——
       一个人不该在一轮对话里同时演两种态度。没有干净人选就退回原池，
       宁可让一个已表态的人再说一句，也不制造新的沉默。 */
    function preferNeutral(pool){
      if(!pool||!pool.length)return pool||[];
      const clean=pool.filter(x=>x&&x.accuse==null);
      return clean.length?clean:pool;
    }
    /* 会议收尾自检（防回退探针）：**同一个人不许既保某人又咬某人**。
       只读本场真正说出口的两本账 —— 背书 `ctx.vouches` 与辩护 `m.defenseLog` ——
       与该 AI 的 `accuse` 对照。命中记一次违例；正常应为 0。
       它不参与任何判定，只负责在日后有人又开一条"支持"通道时立刻报警。 */
    function auditStance(m){
      if(!m)return 0;
      let bad=0;
      const hit=(by,tgt)=>{
        const a=G.agents[by];
        if(!a||tgt==null||a.accuse==null||a.accuse!==tgt)return;
        bad++;
      };
      const vs=(m.ctx&&m.ctx.vouches)||[];
      for(const v of vs)hit(v.by,v.tgt);
      const dl=m.defenseLog||{};
      for(const k in dl){ const row=dl[k]||{}; for(const t in row)hit(+k,+t); }
      if(bad){
        G.stanceViolations=(G.stanceViolations||0)+bad;
        if(G.simMode&&G.simStats)
          G.simStats.stanceViolations=(G.simStats.stanceViolations||0)+bad;
      }
      return bad;
    }
    /* ---- 背书（2026-11-03 信任聚焦）----
       我亲眼看到某人干过足够多正经事 ⇒ 当众说一句"我信他 / 我跟他"。
       门槛复用 `CRED.accuseShieldAt`（与"不再当众指控他"是同一条线），**不新造数值**。
       一场会议最多一次 —— 不然会变成夸夸会，反而把信任又稀释成噪声。
       语料池（`SKLines` 的 `endorse`）没到位时整段跳过，绝不退化成在调用处硬写台词。 */
    function pushEndorse(push,cands){
      if(!push||!cands||!window.SKLines||typeof SKLines.pool!=='function')return;
      if(!SKLines.pool('endorse','cold'))return;
      /* 优先挑本场还没指控过别人的人来背书（软约束，见 preferNeutral） */
      for(const x of preferNeutral(cands)){
        if(!x||x.alien||!x.mind||!x.alive)continue;
        const tc=topCred(x);
        if(!tc)continue;
        if(x.mind.known&&x.mind.known[tc.i])continue;
        /* 2026-11-18 用户报的"左右脑互搏"：同一个 AI 先替某人背书、转头又指控他。
           背书与指控是互斥态度，已经指控的人一律不再背书（反过来由指控侧保证）。
           2026-11-20：闸门统一收进 canSupport —— 除了"已指控"，还挡掉"已经支持过"。 */
        if(!canSupport(x,tc.i))continue;
        const subj=G.agents[tc.i];
        if(!subj||subj===x||!subj.alive||subj.downed)continue;
        /* 态度台账：排期时就记，而不是等台词播完 —— 后文「跟票」「收尾」都在
           同一个同步段里决定，晚记一步就会被它们绕过去。 */
        stanceMark(x,subj.i);
        /* 2026-11-05 二组：背书是**公开事件**，听众当场要收到一条弱正向信任。
           以前只出声、不写分 —— 与 heard_frame 不对称，等于「通道少一条」。
           权重按 MAPPING.cap（15 分）以下的小额计分：只做软证据，压不过任何实证。
           写在 push 回调里、而不是排期时，是为了跟「发言 → 结算」的方向一致。 */
        push(()=>{
          /* 2026-11-18：背书句里有「他{when}在{r}」这种**替别人报位置**的句式，
             {r} 只能来自"我自己亲眼在那间见到他"的那条记忆，不能拿背书者自己的舱室冒充。 */
          const rm=seenRoomOf(x,subj.i);
          say(x.name,pickLine(x,roomSafePool('endorse',x,!!rm),0,
            {t:subj.name,r:rm||'',when:whenWord()}));
          for(const wv of G.agents){
            if(wv===x||!wv.alive||wv.downed||!wv.mind)continue;
            credAdd(wv,subj.i,0.05,'heard_vouch');
            evPush(wv,{kind:'heard_vouch',x:0,y:0,room:null,conf:0.45,
              src:'speech',subj:subj.i,by:x.i});
          }
          const mm=G.meet&&G.meet.ctx;
          if(mm)(mm.vouches=mm.vouches||[]).push({by:x.i,tgt:subj.i});
          if(G.simStats)G.simStats.vouchHeard=(G.simStats.vouchHeard||0)+1;
        });
        if(G.simMode&&G.simStats)G.simStats.endorses=(G.simStats.endorses||0)+1;
        return;
      }
    }
    /* 证据里的舱室名。**两种写法都要认**：真目击存的是 id，异形伪证存的是中文名
       （见 planAlienDeception 里 `room: rr.name`）。
       以前这里只走 roomNameById(id)，伪证传中文名就会渲染成「未知位置」——
       而 AGENTS 立的规矩是"伪证的措辞和真目击一字不差"，一个"未知位置"就把假话出卖了。 */
    function evRoomName(w){
      if(!w||!w.room)return '现场';
      const id=roomIdOfName(w.room);
      return id?roomNameById(id):'现场';
    }
    /* 证据短语（2026-11-03 语料工程）：以前每个 kind 只有一句话，
       五个人指控同一人就出现五条逐字复读。现在短语从 `SKLines.WHY` 抽同义变体，
       **只换措辞**：kind / solid / fake / known / sus / 投票一律不动。
       池子里的短语可以带 {r}（舱室）与 {t}（对象），按同一套槽位渲染。 */
    function evClause(w,who){
      if(!w)return SKLines.why('unknown');
      const key=w.kind==='saw_alien'?'saw_knife':(SKLines.WHY[w.kind]?w.kind:'unknown');
      return fillTpl(who||null,SKLines.why(key),
        {r:evRoomName(w),k:SKLines.CLAIM_ACT[w.claimKind]||'动手'});
    }
    function defenseClause(a,m){
      const seen=seenNames(a,{aliveOnly:true});
      /* 辩护三种口（2026-11-03 内联池迁移）：有同行人 → 请他作证；
         只听见动静 → 承认听到但否认行动；孤身一人 → 声明位置并**划清与案发舱室的关系**。
         以前每条只有 1 句、全场共用，是"这句我听过"的稳定来源。
         ⚠ `{r2}` 必须是案发的舱室（来自 victimInfo），不能退化成"现场"这种空指 ——
         原句就是「但我没去过<案发舱室>」，那才是可被别人核对的信息。 */
      const vi=(m&&m.ctx)?m.ctx.victimInfo:null;
      const myRoom=alibiOf(a).room;
      if(seen.length)return pickLine(a,'respond_witness',0,
        {u:seen[0].name,r:myRoom,when:whenWord()});
      if(a.mind&&a.mind.alert>0.5)return pickLine(a,'heard_deny',0,
        {r:myRoom,when:whenWord()});
      /* 2026-11-08 修：自述舱室 == 案发舱室时，`respond_alone` 的
         「我在{r}…但我没去过{r2}」会变成自相矛盾（实测原句：
         "我一个人在走廊，没人看见也正常；但我没去过走廊"）。
         这种情况改用不引用案发舱室的那一档语料。 */
      if(vi&&vi.room&&myRoom===vi.room)
        return pickLine(a,'respond_alone_same',0,{r:myRoom,when:whenWord()});
      return pickLine(a,'respond_alone',0,
        {r:myRoom,r2:vi?vi.room:'现场',when:whenWord()});
    }
    /* 开场句与自述句（2026-11-03 内联池迁移）
       以前这两处各只有 2~4 条**硬写在调用处**，而它们是每场会议必说的句子 ——
       语料池扩到 850 行之后，玩家最先穿帮的恰恰还是这两句，所以必须一起搬进 SKLines。
       槽位：{r} 舱室 · {t} 对象 · {k} 死因/任务 · {when} 时间词。
       「尸体被移动过 / 我已检查伤口」这两个附注仍然按实际状态拼接，不进语料。 */
    function openingLine(a,m){
      const vi=m.ctx.victimInfo;
      if(!vi)return pickLine(a,m.kind==='day'?'open_nobody':'open_nobody_night',0,{});
      const bi=vi.a?bodyInfo(vi.a):null;
      const moved=bi&&bi.moved?' 尸体被移动过。':'';
      const searched=bi&&bi.searched?' 我已经检查过伤口。':'';
      const ctx={r:vi.room,t:vi.name,k:vi.cause};
      /* 报案句末尾再补一句"谁在场"的追问（同类池子，同一去重口径） */
      return (vi.dead?pickLine(a,'open_body_dead',0,ctx):pickLine(a,'open_body_alive',0,ctx))
        +moved+searched;
    }
    function alibiLine(a,m){
      const f=alibiOf(a),vi=m.ctx.victimInfo;
      if(m.kind==='pre'){
        return pickLine(a,'route_plan',0,{r:f.room,k:f.task||'任务'});
      }
      /* 自述 = 词干（我+时间+舱室）+ 任务子句 + 同路人子句。
         词干与子句都必须**不带句号**，句号在末尾统一补。
         没任务也没同伴时（"白纸"局面），直接说整句 selfcite —— 硬拼词干+子句
         会变成"我今晚在仓库，手上暂时没任务"这种填表腔。 */
      if(!f.task&&!f.nextTask&&!f.witnesses.length&&Math.random()<0.5)
        return pickLine(a,'selfcite',0,{r:f.room,k:f.task||'任务',when:whenWord()});
      /* R13.10：词序 = **证据强弱序**（同路人 > 已完成的活 > 位置）。
         公开口径两条：「任务才是最硬的口供」「两人不在一起就不构成 alibi」
         （§14.4 有逐字摘录）。旧实现固定用 `stem_room`（"我在哪儿"）开头，同路与任务
         只能挂在后半 —— 实测 40 局里 `我+时间+舱室` 开头占 29.5%，玩家听到的前三句
         因此清一色同款。**全部复用既有三个池，不新建类别、不加额度**；
         同路句的地点仍只能来自 `seenRoomOf`，查不到就由 `roomSafePool` 整句不选。
         池子里的词干与子句都不带句号（沿用原口径），所以这里按句拼装再统一补标点。 */
      const parts=[];
      /* 子句池历史上是**接在词干后面**的，所以句首带「，」、句尾带「。」。
         换成可以前置之后，两头都得剥干净，否则会拼出「，铁砧也在那儿。」这种开头。
         只剥两端，不动句中 —— 池子里万一有两句，中间那个句号得留着。 */
      const addFrag=s=>{s=String(s||'').replace(/^[，、；。\s]+/,'')
        .replace(/[，、；。\s]+$/,'').trim();if(s)parts.push(s);};
      const stem=()=>pickLine(a,'stem_room',0,
        {r:f.room,when:whenWord(),k:f.task||'任务'});
      if(f.witnesses.length){
        const w0=f.witnesses[0],wm=seenRoomOf(a,w0.i);
        addFrag(pickLine(a,roomSafePool('mate_clause',a,!!wm),0,
          {r:wm||'',t:w0.name,when:whenWord()}));
        addFrag(stem());
        if(f.task)addFrag(pickLine(a,'task_done_clause',0,{k:f.task}));
        else if(f.nextTask)addFrag(pickLine(a,'task_next_clause',0,{r:f.nextRoom,k:f.nextTask}));
      } else if(f.task){
        addFrag(pickLine(a,'task_done_clause',0,{k:f.task}));
        addFrag(stem());
      } else {
        addFrag(stem());
        if(f.nextTask)addFrag(pickLine(a,'task_next_clause',0,{r:f.nextRoom,k:f.nextTask}));
        else addFrag(pickLine(a,'task_none_clause',0,{}));
      }
      let line=(parts.length?parts.join('。')+'。':'');
      const why=a.accuse!=null?(a.accuseWhy||evidenceReason(a,a.accuse)):null;
      /* 2026-11-01：异形也会**公开指控**（诬陷），不再限制 !a.alien。
         伪证的措辞和真目击一字不差 —— 听众无从分辨，这正是诬陷的意义。 */
      if(why){
        /* 2026-11-08 第 6 批：自述里的指控尾句也走 evidenceCore。
           以前这里只拼 evClause（可能是"他跟现场对不上"），缺动作；
           现在固定先给"我看见他{动作}"，再用 evClause 补细节 —— 四要素齐。 */
        const tt=G.agents[a.accuse];
        const core=evidenceCore(a,why,tt,m);
        let tail=core.tail.replace(/。$/,'');
        /* 细节句照旧取出（消耗同一处随机流），但只在一部分席位/目标上拼进去；
           不用新的 Math.random —— 文本批次不改随机路径，否则同 seed 的胜率会被挪位。 */
        const detail=evClause(why);
        if(((a.i+a.accuse)%3)!==0)tail+='——'+detail;
        line+=' '+tail+'。我投'+nameOf(a.accuse)+'。';
        /* 真人说完证据会顺手甩一句号召/态度（"直接票了""铁狼无疑"）。
           35% 概率补一句，避免每条都拖长。 */
        if(Math.random()<0.35)line+=' '+flavor(a,'call',{t:nameOf(a.accuse)});
      }
      const sawVictim=vi?seenNames(a).find(w=>w===vi.a):null;
      if(sawVictim)line+=' '+vi.name+'从我那边经过，当时还没事。';
      else if(!a.alien&&a.accuse!=null&&a.suspect!=null&&vi){
        line+=' 我看见'+nameOf(a.accuse)+'对'+vi.name+'动了手。';
      }
      return line;
    }
    function pickChallenge(claims,cands){
      for(const s of claims){
        const c=cands.find(x=>x!==s.a&&alibiOf(x).room===s.room&&!seenNames(x).includes(s.a));
        if(c)return {c,s,kind:'doubt'};
      }
      for(const s of claims){
        /* 2026-11-18：支持与指控互斥 —— 已经要投这个人的人，不能再跳出来替他作证
           （"一会说支持、一会说他是异形"就是这么来的）。 */
        const c=cands.find(x=>x!==s.a&&x.accuse!==s.a.i&&seenNames(x).includes(s.a));
        if(c)return {c,s,kind:'support'};
      }
      const s=claims[claims.length-1];
      if(!s)return null;
      const c=cands.find(x=>x!==s.a);
      return c?{c,s,kind:'ask'}:null;
    }
    function challengeText(ch){
      /* 对质与回应（2026-11-03 内联池迁移）：这三段以前每个只有 3 条硬写在调用处，
         而它们是**玩家每次发言都会触发**的回应 —— 池子小就等于每两三局原句重演。
         {r} = 对方声称的舱室，{r2} = 案发舱室，{u} = 被提到的第二人。 */
      if(ch.kind==='doubt')return pickLine(ch.c,'doubt_room',0,
        {t:ch.s.a.name,r:ch.s.room,when:whenWord()});
      if(ch.kind==='support')return pickLine(ch.c,'support_claim',0,
        {t:ch.s.a.name,r:ch.s.room,when:whenWord()});
      return pickLine(ch.c,'ask_alone',0,{t:ch.s.a.name,when:whenWord()});
    }
    function respondText(ch,m){
      const s=ch.s;
      if(ch.kind==='support')return pickLine(s.a,'respond_support',0,
        {t:ch.c.name,r:alibiOf(s.a).room,when:whenWord()});
      const vi=m.ctx.victimInfo;
      if(s.a.alien)return pickLine(s.a,'alien_dodge',0,
        {u:vi?vi.name:'那件事',r:alibiOf(s.a).room,when:whenWord()});
      const f=alibiOf(s.a);
      if(f.witnesses.length)return pickLine(s.a,'respond_witness',0,
        {u:f.witnesses[0].name,r:f.room,when:whenWord()});
      return pickLine(s.a,'respond_alone',0,
        {r:f.room,r2:vi?vi.room:'现场',when:whenWord()});
    }
    /* 人类完整证言的前缀（2026-11-08 用户裁定「人类也加完整证言」）
       ------------------------------------------------------------
       第 4 批把异形台词压下去之后，四要素齐全率只剩 ~6%：人类的指控大多
       只有对象，位置 / 时间 / 动作三缺二。真人指控通常先说清"我在哪、
       什么时候、看见什么"，再指人 —— 这四样凑齐，听的人才可能复核。
       口径：
         · 有硬证（saw_*）→ 说我看见的动作 + 案发舱室；
         · 有 suspect（目击凶手）→ 说我看见他动手；
         · 纯怀疑 → **用反证**："我{when}在{my}，没看见他出刀或钻管道" ——
           这是真实的（他确实在那儿、确实没看见），绝不编造目击。
       只给**指控**加前缀；自述 / 辩护不动。 */
    function actWord(kind){
      const m={saw_pipe:'钻管道',saw_knife:'出刀',saw_sabotage:'破坏设备',
        saw_bot:'停摆机器人',saw_shot:'开枪',saw_breaker:'拉闸',
        terminator:'身份公开是异形',saw_drag:'拖尸体',saw_drag_away:'拖尸体'};
      return m[kind]||'带着刚出刀的红光';
    }
    /* 证言的"四要素核"：时间 / 位置 / 动作 / 对象。
       人类与异形共用这一条生成路径 —— 这就是「语言对称」：
       两边都能说出结构一致的证词，区别只在内容真假，不在句式。
       返回 {lead, tail}：
         · lead 用于独立指控句（自己带"我{when}在{room}"）；
         · tail 用于自述句的尾句（自述已经说过时间和自己的位置）。 */
    function evidenceCore(a,why,t,m){
      const my=alibiOf(a).room||'现场';
      const when=whenWord();
      const kn=bestKnownTarget(a);
      const knownHit=!!(kn&&t&&kn.i===t.i);
      /* 2026-11-21 修左右脑互搏（语言面）：反证型疑点不是目击。
         contradiction 条目的 kind 是从记忆证据借来的 saw_agent，旧写法拿它
         当"我亲眼看见他{动作}"，等于让一个只核过口供的 AI 凭空作伪证。
         异形的伪证（fake:true）不受此限 —— 它本来就是故意冒充目击。 */
      const contra=!!(why&&!why.fake&&typeof why.reason==='string'&&
        why.reason.indexOf('contradiction')===0);
      const sight=!contra&&(knownHit||!!(why&&String(why.kind||'').indexOf('saw_')===0));
      /* 终结者明牌不是"我看见他出刀"，是公开身份 —— 台词不能伪造目击动作 */
      if(knownHit&&kn.known&&kn.known.kind==='terminator'){
        return {
          lead:'终结者时刻身份已经公开，我确认他是异形。',
          tail:'他的身份是公开的异形。',
        };
      }
      if(why&&typeof why.reason==='string'&&why.reason==='followed'&&t){
        /* 被跟随的控诉（2026-11-21 新机制发言受体）：说出口 → 听众按 heard_accuse 结算 */
        const ln=pickLine(a,'followed_me',0.5,{t:t.name});
        return { lead:ln, tail:ln };
      }
      if(why&&typeof why.reason==='string'&&why.reason==='loot_bullet'&&t){
        const ln=pickLine(a,'loot_bullet_sus',0.5,{t:t.name});
        return { lead:ln, tail:ln };
      }
      if(contra&&t){
        const roomSeen=why.room?evRoomName(why):'';
        return {
          lead:'我'+when+'在'+my+'，'+t.name+'的口供跟我的目击对不上'+
            (roomSeen&&roomSeen!=='现场'?'——'+roomSeen+'那次':'')+'。',
          tail:t.name+'的口供跟我的目击对不上。',
        };
      }
      if(sight){
        const kind=knownHit?kn.known.kind:why.kind;
        const evRoom=knownHit
          ?(kn.known.room?roomNameById(kn.known.room):'')
          :(why.room?evRoomName(why):'');
        const inRoom=(evRoom&&evRoom!=='现场'&&evRoom!==my)?('在'+evRoom):'';
        const act=actWord(kind);
        return {
          lead:'我'+when+'在'+my+'，亲眼看见他'+inRoom+act+'。',
          tail:'我看见他'+inRoom+act+'。',
        };
      }
      if(a.suspect!=null&&t){
        const vi=m&&m.ctx?m.ctx.victimInfo:null;
        const vn=vi?vi.name:'人';
        return {
          lead:'我'+when+'在'+my+'，看见他对'+vn+'动了手。',
          tail:'我看见他对'+vn+'动了手。',
        };
      }
      return {
        lead:'我'+when+'在'+my+'，没看见他出刀或钻管道。',
        tail:'我没看见他出刀或钻管道。',
      };
    }
    function evidenceLead(a,why,t,m){ return evidenceCore(a,why,t,m).lead; }
    function accuseLine(a,m){
      if(a.accuse==null)return null;
      const t=G.agents[a.accuse];
      if(!t||!t.alive||t.downed)return null;
      const why0=a.accuseWhy||evidenceReason(a,a.accuse);
      const core=evidenceCore(a,why0,t,m);
      const lead=core.lead;
      const kn=bestKnownTarget(a);
      /* 确证档：人类与异形共用同一句式和同一个语料池（语言对称）。
         异形的"确证"只可能来自伪证（accuseWhy.solid），内容是假的，形式必须一样 ——
         否则玩家只要听谁说了"我确证"就能分辨阵营，等于把伪装机制白送。 */
      const fakeKnown=!kn&&a.alien&&why0&&why0.solid;
      /* 终结者明牌：不是"我看见他出刀"，而是"身份已经公开" */
      if(kn&&kn.i===a.accuse&&kn.known&&kn.known.kind==='terminator')
        return '身份已经公开：'+t.name+'是异形。我投'+t.name+'。';
      if((kn&&kn.i===a.accuse)||fakeKnown){
        const k=(kn&&kn.i===a.accuse)?kn.known.kind:why0.kind;
        const rm=(kn&&kn.i===a.accuse)
          ?(kn.known.room?roomNameById(kn.known.room):'现场')
          :(why0.room?evRoomName(why0):'现场');
        /* 「他是异形」这句**必须**留在池子里每一条中（known_accuse_hard 的语义底线：
           确证是结论不是怀疑，措辞要和普通指控拉开；门禁按 known 状态断言，不按字面）。
           这一档语料本身已经四要素齐（{when}{r}{k}{t}），所以**不再加 lead** ——
           否则会变成"我今晚在医疗间，亲眼看见他出刀。…今晚他在医疗间出刀"这种复读。 */
        return pickLine(a,'known_accuse_hard',0,
          {t:t.name,r:rm,k:actWord(k),when:whenWord()});
      }
      /* 语言对称（2026-11-08 第 6 批）：软指控也要先给"时间+位置+动作"，再给结论。
         异形与人类走同一条 evidenceCore；只是结论池一个偏含糊、一个偏情绪。 */
      if(a.alien)return lead+pickLine(a,'alien_accuse_soft',0,
        {t:t.name,when:whenWord()});
      /* 准-确证（almost.foe）：**可以说「我基本确定」，但绝不说「我亲眼看见」**——
         这是三档确信度的中间那一档，也是 `empty_accuse` 惩罚仍然有意义的前提。 */
      const af=almostFoeOf(a,a.accuse);
      if(af)return lead+pickLine(a,'almost',0,
        {t:t.name,conf:(af.conf*100|0),r:alibiOf(a).room,when:whenWord()});
      /* 2026-11-18（R12.7 / R12.8 语料落地）：**没有硬证据**时，人类 AI 改用自己
         真实的情绪与信誉来给理由 —— 记仇（他带头咬过我）/ 感恩（他救过我）/
         信誉负端（他反复带错节奏，说话不值钱）。判断层早就在用这三条轴
         （grudge / trust / cred），只是语料层一直说不出来，玩家听到的永远是
         一句"我没看见他出刀"——那不是人，是复读机。
         注意这里**不接 lead**：lead 是"我没看见"，和"我记着他上次咬我"是两句话，
         拼在一起会自相矛盾。 */
      if(why0==null&&a.suspect==null){
        const slot={t:t.name,r:alibiOf(a).room,when:whenWord()};
        /* 2026-11-20 两轴合并：理由只读 T（身份信任）与 E（情绪）。
           记仇 = E 负端；说话不值钱 = T 负端；救过我 = E 正端。 */
        const E=emotionOf(a,t.i), T=trustScore(a,t.i);
        if(E<=-0.5)return fillTpl(a,SKLines.why('wrong_lead'),slot)+'我投'+t.name+'。';
        if(T<=-0.3)return fillTpl(a,SKLines.why('low_cred'),slot)+'我投'+t.name+'。';
        if(E>=0.4)return fillTpl(a,SKLines.why('saved_me'),slot)+'我投'+t.name+'。';
      }
      if(a.suspect!=null)return lead+'我投'+t.name+'，不是猜的。';
      if(why0)return lead+'我投'+t.name+'。';
      /* 熵低（局面清楚）时语气更肯定；熵高时承认自己没看清 —— 都是人话 */
      if(a._hedge)return lead+pickLine(a,'hedge',0,
        {t:t.name,r:alibiOf(a).room,when:whenWord()});
      return lead+(pickLine(a,'accuse',0,{t:t.name,when:whenWord()})||
        ('我投'+t.name+'，他的说法和我看到的对不上。'));
    }
    /* 异形会议欺骗：被确证时先反驳，再可能反咬一个"钻管道 / 带红光"的假目击；
       没有被确证时偶尔主动搅浑水。假话只进 ctx.frames 与传闻嫌疑
       （heard_frame），永远不写 mind.known，也不改变真目击者的投票锁定。
       听众若用自己的 saw_agent 记忆抓到说谎者的假口供，会反过来怀疑说谎者。 */
    function planAlienDeception(m,cands,sureAcc){
      const out={frames:[],lines:[]};
      if(!m||m.kind==='pre')return out;
      const vi=m.ctx?m.ctx.victimInfo:null;
      const pool=G.agents.filter(x=>x.alive&&!x.downed&&(x!==G.me||G.spectMode));
      /* 2026-11-08：已经先发制人的人不再参与这一轮的构陷/反咬 ——
         它的靶子与口供已经在会议开头定好了，再被覆盖就会变成
         "嘴上说是 A、票上写 B"（门禁 B3 的 why.fake/opening 断言会抓这个）。 */
      const aliens=pool.filter(x=>x.alien&&!(x.accuseWhy&&x.accuseWhy.opening));
      if(!aliens.length)return out;
      const sureKn=sureAcc?bestKnownTarget(sureAcc):null;
      const sureTgt=sureKn?G.agents[sureKn.i]:null;
      let liar=null,counter=false;
      if(sureTgt&&sureTgt.alien&&(sureTgt!==G.me||G.spectMode)){
        liar=sureTgt;counter=true;
      }else if(Math.random()<SKSanity.FRAME.chance){
        /* 2026-11-07：接回 FRAME.chance 真源（此前硬编码 0.4，配置是死的）。 */
        liar=aliens[Math.floor(Math.random()*aliens.length)];
      }
      if(!liar)return out;
      /* 绝不构陷已经认出的队友；只把水泼到非队友身上 */
      const targets=pool.filter(x=>x!==liar&&(!vi||x!==vi.a)&&!isMate(liar,x.i));
      if(!targets.length)return out;
      let tgt=null;
      if(counter&&sureAcc&&sureAcc.alive&&!sureAcc.downed&&sureAcc!==liar&&Math.random()<0.65)tgt=sureAcc;
      /* 顺势构陷与被公开指控后的反咬（只读公开指控信息，不读内心） */
      if(!tgt){
        const back=G.agents.find(x=>x&&x!==liar&&x.alive&&!x.downed&&!isMate(liar,x.i)&&x.accuse===liar.i);
        if(back)tgt=back;
      }
      if(!tgt){
        const f=alienFrameTarget(liar,targets);
        if(f.t){tgt=f.t;if(G.simStats)G.simStats.alienFrameFollow=(G.simStats.alienFrameFollow||0)+1;}
      }
      if(!tgt)tgt=targets[Math.floor(Math.random()*targets.length)];
      if(!tgt)return out;
      /* 协同指控：人类占多数时触发率更高；平时说软话，反咬或 hardLine 命中才说硬话 */
      const humanAlive=pool.filter(x=>!x.alien).length;
      const coRate=humanAlive>aliens.length?SKSanity.COFRAME.chance:SKSanity.COFRAME.minorityChance;
      const coOn=Math.random()<coRate&&aliens.length>1;
      const sureKind=sureKn?sureKn.known.kind:null;
      const softFrame=!counter&&Math.random()>=(SKSanity.MISLEAD.hardLine||0.15);
      const softK=['sus_high','quick_report','heard_frame','near_body','heard_claim'];
      const hardK=['saw_knife','saw_red','saw_pipe','saw_sabotage','saw_shot','saw_knife_self','saw_knife_self'];
      const kind=softFrame
        ? softK[Math.floor(Math.random()*softK.length)]
        : (counter?(sureKind==='saw_pipe'?(Math.random()<0.7?'saw_pipe':'saw_red'):
          (sureKind==='saw_red'?(Math.random()<0.7?'saw_red':'saw_pipe'):
            hardK[Math.floor(Math.random()*hardK.length)]))
          :hardK[Math.floor(Math.random()*hardK.length)]);
      /* 附议者（2026-11-07）：coOn 时多个异形共享同一靶子；否则维持原来的
         "1 个已认出队友帮腔"。frame.ally 仍指向第一个，兼容既有渲染与门禁。 */
      const allies=[];
      if(coOn){
        const others=aliens.filter(x=>x!==liar&&x!==tgt);
        /* 优先让认出 liar 的队友帮腔，其余异形按池子顺序补位 */
        others.sort((p,q)=>(isMate(q,liar.i)?1:0)-(isMate(p,liar.i)?1:0));
        for(const x of others){
          if(allies.length>=Math.max(0,SKSanity.COFRAME.maxAccusers-1))break;
          allies.push(x);
        }
      }else{
        const one=pool.find(x=>x.alien&&x!==liar&&x!==tgt&&isMate(x,liar.i));
        if(one)allies.push(one);
      }
      const ally=allies[0]||null;
      /* 强制统一票型只对「协同诬陷」生效（coOn）：
         几个人嘴上一起咬 A、票却各投各的，就不是共同指控了。
         ⚠ 旧的单队友帮腔分支（coOn=false）不覆盖它的票 —— 那条线是
         2026-11-06 就有的「顺势踩公开热靶」行为，覆盖它会把异形的票
         带离场上公开靶子（test-v3.cjs 的 SOC 用例专测这条）。 */
      if(coOn)for(const x of allies){
        x.accuse=tgt.i;
        x.accuseWhy={kind:kind,room:null,reason:'协同附议',fake:true};
      }
      const own=alibiOf(liar), tf=alibiOf(tgt);
      /* 管道只存在 4 个舱室：构陷目标自述的房间如果没有管道口，
         就换一间真有管道的舱室，不能凭空在医疗间/走廊“钻管道”。 */
      let room=tf.room||null;
      if(kind==='saw_pipe'){
        const names=pipeRoomIds().map(roomNameById);
        if(names.indexOf(room)<0)room=names.length?names[Math.floor(Math.random()*names.length)]:null;
      }
      /* P2-3：兜底不许再填 '走廊' —— 走廊没有管道口，"在走廊钻管道"是一句
         当场就能被地图拆穿的假话。真拿不到管道舱时宁可降级成"红光"，
         也就是把 claim 换掉，而不是给一个假地点。 */
      if(!room&&kind!=='saw_pipe')room='走廊';
      const claim=kind==='saw_pipe'&&room
        ?'我亲眼看见'+tgt.name+'在'+room+'钻进了管道'
        :'我亲眼看见'+tgt.name+'身上带着刚出刀的红光';
      const denial=sureKind==='saw_pipe'?'我没钻过管道':
        (sureKind==='saw_red'?'我没出过刀':
        (sureKind==='saw_knife'?'我没杀过人':
        (sureKind==='saw_sabotage'?'我没破坏过设备':
        (sureKind==='saw_bot'?'我没碰过机器人':'我没动过手'))));
      const rebut=(counter?denial+'。':'')+'我'+whenWord()+'在'+own.room+'，'+claim+'。';
      const frame={by:liar.i,target:tgt.i,kind:kind,room:room,ownRoom:own.room,
        sureKind:sureKind,text:rebut,reaffirm:null,response:null,caught:null,
        ally:ally?ally.i:null,allyText:null,co:allies.map(x=>x.i)};
      if(ally&&ally.accuse!==liar.i){
        /* 同上：确证过说谎者的人不会反过来替他背书 */
        frame.allyText='我'+whenWord()+'在'+alibiOf(ally).room+'，我也看见了：'+tgt.name+
          (kind==='saw_pipe'?'钻进了管道':'身上带着刚出刀的红光')+'。'+liar.name+'没撒谎。';
        /* 为已被自己确证的异形辩护，会引来“你是不是同伙”的怀疑 */
        for(const w of G.agents){
          if(w.alien||!w.alive||w.downed||!w.mind)continue;
          if(w.mind.known&&w.mind.known[tgt.i])susAdd(w,ally.i,2,'defended_suspect');
        }
      }
      /* 反咬目标如果不是证人，让它自己回应（不读阵营，谁被点名谁说话） */
      if(tgt!==sureAcc&&(tgt!==G.me||G.spectMode)){
        const tRoom=alibiOf(tgt).room;
        frame.response=kind==='saw_pipe'
          ?'我没钻过管道。那会儿我在'+tRoom+'，谁能给我作证？'
          :'我身上没有红光。那会儿我在'+tRoom+'，别只凭一句话。';
      }
      /* 真目击者不吃这一套：重申自己看见的是谁 */
      if(counter&&sureAcc&&(sureAcc!==G.me||G.spectMode)&&sureAcc.alive&&!sureAcc.downed){
        const knownRoom=sureKn&&sureKn.known&&sureKn.known.room;
        const wRoom=kind==='saw_pipe'&&knownRoom?roomNameById(knownRoom):alibiOf(sureAcc).room;
        const act=kind==='saw_pipe'?'钻管道':'带着红光';
        frame.reaffirm='我没看错，'+liar.name+'。我'+whenWord()+'在'+wRoom+'，亲眼看见'+act+'的就是你'+
          (tgt===sureAcc?'。':'，不是'+tgt.name+'。');
      }
      /* 听众用自己的时间线记忆拆谎：说谎者假口供里的舱室与目击记录对不上。
         2026-11-01 修量词：只比最近 45 秒，且窗口内**有一条对得上就不算说谎**；
         没有任何记录（checked=0）的听众闭嘴 —— 不再拿过期位置定罪。 */
      for(const w of G.agents){
        if(w===liar||w===tgt||w===sureAcc||!w.alive||w.downed||w.alien||!w.mind)continue;
        const r=checkAlibi(w,liar.i,own.roomId,null,null,null);
        if(r.checked===0||r.match)continue;
        const seen=roomNameById(r.evidence.room);
        const tw=SKSanity.alibiTimeWord(r.age);
        frame.caught={i:w.i,e:r.evidence,age:r.age,
          text:'我'+tw+'在'+seen+'看见'+liar.name+'了。你说你在'+own.room+'？对不上。'};
        break;
      }
      /* 传闻嫌疑：没有确证的听众只加很少的 heard_frame；
         抓到假口供的听众反过来怀疑说谎者。真目击者（有 known）不受影响。 */
      const hearers=[];
      for(const w of G.agents){
        if(w===liar||w===tgt||w===sureAcc||!w.alive||w.downed||!w.mind)continue;
        if(bestKnownTarget(w))continue;
        hearers.push(w);
      }
      /* 2026-11-05 二组：传闻证据侧以前也是所有人同一增量（0.26）。
         现在按「当时几个人在场 / 是否断电 / 附近是否刚出事」各自抽样：
         一屋子人听同一句话，记住的强度本来就不一样。 */
      const hbase=witnessCtxMul(liar.x,liar.y,hearers.length);
      const hjit=function(){return Math.max(0.72,Math.min(1.10,hbase*(0.94+Math.random()*0.12)));};
      for(const w of hearers){
        if(frame.caught&&frame.caught.i===w.i){
          susAddContradiction(w,liar.i,0.24,'contradiction_lie',frame.caught.e);
        }else{
          const ev={kind:'heard_frame',x:0,y:0,room:null,conf:0.32,src:'speech',subj:tgt.i,by:liar.i};
          evPush(w,ev);
          /* 0.26 传闻构陷 + 进入公开声势池（有 known 的听众不进此段） */
          susAdd(w,tgt.i,Math.min(SKSanity.HEARD.cap,0.26*80*hjit()),'heard_frame',ev);
          if(m&&m.ctx&&Array.isArray(m.ctx.testimony)){
            m.ctx.testimony.push({li:w.i,by:liar.i,tgt:tgt.i,wgt:0.02,reason:'heard_accuse',ev:ev,said:1,frame:1});
          }
          /* 协同诬陷：每个附议者再补一份递减的传闻嫌疑 */
          allies.forEach((x,k)=>{
            const ev2={kind:'heard_frame',x:0,y:0,room:null,conf:0.3,src:'speech',subj:tgt.i,ally:1,by:x.i,co:k+1};
            evPush(w,ev2);
            const wgt=(k===0?0.08:SKSanity.COFRAME.extraWgt*Math.pow(SKSanity.COFRAME.extraWgtDecay,k-1))*hjit();
            susAdd(w,tgt.i,Math.min(SKSanity.HEARD.cap,wgt*80),k===0?'heard_frame_ally':'heard_frame_co',ev2);
          });
        }
      }
      /* 让说谎者的投票与假口供保持一致；其他 AI 的目标不动 */
      liar.accuse=tgt.i; liar.accuseWhy={kind:kind,room:null,reason:'反咬'};
      out.frames.push(frame);
      out.lines.push(()=>say(liar.name,rebut));
      if(frame.allyText)out.lines.push(()=>say(ally.name,frame.allyText));
      allies.slice(1).forEach(x=>{
        out.lines.push(()=>say(x.name,'我'+whenWord()+'在'+alibiOf(x).room+'，我也看见了：'+tgt.name+
          (kind==='saw_pipe'?'钻进了管道':'身上带着刚出刀的红光')+'。'+liar.name+'没撒谎。'));
      });
      if(G.simStats&&allies.length>1)G.simStats.coFrames=(G.simStats.coFrames||0)+allies.length;
      if(frame.response)out.lines.push(()=>say(tgt.name,frame.response));
      if(frame.caught)out.lines.push(()=>say(G.agents[frame.caught.i].name,frame.caught.text));
      if(frame.reaffirm)out.lines.push(()=>say(sureAcc.name,frame.reaffirm));
      return out;
    }
    function pickResponder(m,cands){
      const spoken=(m.lines||[]).map(l=>l.who);
      const fresh=cands.filter(a=>spoken.indexOf(a.name)<0);
      const pool=fresh.length?fresh:cands;
      return pool[Math.floor(Math.random()*pool.length)];
    }
    /* 人类互相辩护（2026-10-31）：人类也会替人说话，不只是异形护队友。
       约束保留：手上有对该人的确证时绝不辩护（当场自相矛盾）；
       只替「人类 + 正被普通指控」的人开口，概率 55%。
       决策放在同步段调用，蒙特卡洛也能统计到次数。 */
    function decideHumanDefend(cands){
      const accusers=cands.filter(a=>a.accuse!=null&&G.agents[a.accuse]&&
        G.agents[a.accuse].alive&&a.accuse!==a.i);
      for(const a0 of accusers){
        const tgt=G.agents[a0.accuse];
        /* 2026-11-01：删掉 `tgt.alien` —— 原来人类**永远不会替异形说话**，
           等于让 AI 读了身份答案（违反「不得读取 alien 身份」）。
           结果就是「装了好几天的人永远换不来一句辩护」，伪装收益是假的，
           也让 F2 的「昨天保他、今天咬他」在真实对局里根本演不出来。
           现在只按规则判断：没亲眼确证过他，就可能替他说话。 */
        if(!tgt||!tgt.alive||tgt.downed)continue;
        /* 2026-11-20 态度互斥：辩护 = 公开支持，所以①不许挑"自己已经指控过这个目标"的人
           （旧写法只排除 a0，别的同案指控者仍会被挑成辩护人 —— 这就是"左右脑互搏"的主因）；
           ②优先挑本场还没指控过任何人的人（preferNeutral），实在没有才退回原池。 */
        const pool0=cands.filter(x=>!x.alien&&x!==a0&&x!==tgt&&x.alive&&!x.downed&&
          !(x.mind&&x.mind.known&&x.mind.known[tgt.i])&&
          !almostFoeOf(x,tgt.i)&&canSupport(x,tgt.i));
        const pool=preferNeutral(pool0);
        if(!pool.length)continue;
        /* 替人辩护的意愿由性格决定（社交的人更爱开口，激进的人更敢顶嘴） */
        const defender=pool[(Math.random()*pool.length)|0];
        if(Math.random()>SKTrait.C.defendChance(defender))continue;
        const by=defender;
        if(G.stats)G.stats.humanDefends=(G.stats.humanDefends||0)+1;
        if(G.simMode&&G.simStats)G.simStats.humanDefends++;
        return {by:by,target:tgt,accuser:a0};
      }
      return null;
    }
    /* 异形也会质疑「尸体还热就喊人」的报案者（2026-10-31）。
       只搅浑水，不写 known、不加确证；40% 概率出手，优先自己没被确证的异形。 */
    function decideAlienDoubt(m,cands){
      const q=m&&m.ctx&&m.ctx.quick;
      if(!q||q.age>10||q.reporter==null)return null;
      const rp=G.agents[q.reporter];
      if(!rp||!rp.alive||rp.downed)return null;
      const pool=cands.filter(x=>x.alien&&x!==rp);
      if(!pool.length)return null;
      if(Math.random()>0.4)return null;
      const by=pool[Math.floor(Math.random()*pool.length)];
      if(G.simMode&&G.simStats)G.simStats.reportDoubts++;
      return {by:by,reporter:rp};
    }
    /* 2026-11-06 用户裁定：异形偶尔指控一个**已认出的队友**，用“大义灭亲”洗白。
       只使用 a.mates（亲眼确认的队友），不读系统队友表；每个会议最多一次。
       如果队友最后被逐且翻出是异形，settleAccountability 会给投票者 +cred，
       这就是洗白的兑现口；没有额外新分数。 */
    function planMateBus(m,cands,deception){
      const out={frames:[],lines:[]};
      if(!m||m.kind==='pre')return out;
      if(Math.random()>=SKSanity.MISLEAD.busChance)return out;
      /* 2026-11-07：协同诬陷的附议者也算"已用过"，避免同一异形
         在同一场会议既附议又大义灭亲 */
      const used=new Set(((deception&&deception.frames)||[])
        .reduce((a,f)=>a.concat([f.by],f.co||[]),[]));
      const alive=G.agents.filter(x=>x.alien&&x.alive&&!x.downed&&(x!==G.me||G.spectMode));
      const liar=alive.find(x=>{
        if(used.has(x.i))return false;
        return Object.keys(x.mates||{}).some(k=>{
          const t=G.agents[+k];
          return t&&t.alien&&t.alive&&!t.downed&&t!==x;
        });
      });
      if(!liar)return out;
      const mates=Object.keys(liar.mates||{}).map(Number).filter(i=>{
        const t=G.agents[i];
        return t&&t.alien&&t.alive&&!t.downed&&t!==liar;
      });
      if(!mates.length)return out;
      const mate=G.agents[mates[Math.floor(Math.random()*mates.length)]];
      const kind=Math.random()<0.5?'saw_pipe':'saw_red';
      let room=alibiOf(mate).room;
      if(kind==='saw_pipe'){
        const names=pipeRoomIds().map(roomNameById);
        if(names.indexOf(room)<0)room=names.length?names[Math.floor(Math.random()*names.length)]:null;
      }
      /* P2-3：同 planAlienDeception —— "钻管道"必须落在真有管道口的舱室，
         拿不到就降级成"红光"，不用 '走廊' 冒充。 */
      if(!room&&kind!=='saw_pipe')room='走廊';
      const text=kind==='saw_pipe'&&room
        ?'我'+whenWord()+'在'+alibiOf(liar).room+'，亲眼看见'+mate.name+'在'+room+'钻进了管道'
        :'我'+whenWord()+'在'+alibiOf(liar).room+'，亲眼看见'+mate.name+'身上带着刚出刀的红光';
      /* 传闻嫌疑：和普通构陷同一条 heard_frame 通道，绝不写 known。 */
      for(const w of G.agents){
        if(w===liar||w===mate||!w.alive||w.downed||w.alien||!w.mind)continue;
        if(bestKnownTarget(w))continue;
        const ev={kind:'heard_frame',x:0,y:0,room:null,conf:0.30,src:'speech',
          subj:mate.i,by:liar.i,bus:1};
        evPush(w,ev);
        susAdd(w,mate.i,Math.min(SKSanity.HEARD.cap,0.22*80),'heard_frame',ev);
      }
      liar.accuse=mate.i;
      liar.accuseWhy={kind:kind,room:null,reason:'队友洗白',fake:true,bus:true};
      liar._busTarget=mate.i;
      out.frames.push({by:liar.i,target:mate.i,kind:kind,room:room,
        ownRoom:alibiOf(liar).room,sureKind:null,text:text,reaffirm:null,
        response:null,caught:null,bus:true,ally:null,allyText:null});
      out.lines.push(()=>say(liar.name,text));
      if(G.simStats)G.simStats.busAccusals=(G.simStats.busAccusals||0)+1;
      return out;
    }
    function startChatter(m){
      stopChatter();
      /* 旁观模式下 0 号是独立 AI，不是"玩家席位"，必须进入发言与投票池 */
      const ai=G.agents.filter(a=>a.alive&&!a.downed&&(a!==G.me||G.spectMode));
      if(!ai.length)return;
      /* 发言权倾斜（P-a，2026-11-01）：不再纯随机打乱 —— 真人局里是「2~3 个人说掉
         大半的话，其余人一两句」。排序分 = 手上有多少东西要说（确证/准-确证/指控/
         目击记录）+ soc 性格 + 一点随机。有料的人先开口，安静的人自然落到后面，
         再配 F5 的「沉默也是线索」才闭环。soc 性格轴已于 2026-11-05 换成实际台词数。 */
      const talkScore=a=>{
        let s=Math.random();
        if(a.mind){
          if(a.mind.known&&Object.keys(a.mind.known).length)s+=2.0;
          if(a.mind.almost&&Object.keys(a.mind.almost.foe||{}).length)s+=1.2;
          if(a._retract!=null)s+=1.5;
          if(a.accuse!=null)s+=1.0;
          const why=Object.keys(a.mind.why||{}).length;s+=Math.min(1.0,why*0.12);
        }
        s+=0.6*Math.min(1,(a.talkN||0)/SKSanity.MIND.talkScoreN);
        /* 2026-11-08 用户裁定「压制异形发言频率」：异形几乎必有 accuse（+1.0），
           人类经常没有 —— 排序天然把异形推到前三位，实测异形说了 51.4% 的话。
           这里只给发言权一个阵营偏置，不改任何判据。 */
        if(a.alien)s-=SKSanity.SPEECH.alienBias;
        return s;
      };
      const cands=ai.slice().sort((x,y)=>talkScore(y)-talkScore(x));
      m.ctx.aiCands=cands.map(a=>a.i);
      const D=Math.max(12,m.discuss||25);
      /* 排期收尾：最后一条贴着"结束前 endPad 秒"，最短不低于 minPlan 秒
         （2026-11-03 外提，数值来自 SKSanity.MEET，与讨论时长联动而不是写死 60 秒） */
      const endAt=Math.max(SKSanity.MEET.minPlan*1000,
                           D*1000-SKSanity.MEET.endPad*1000);
      const agenda=[];
      /* 2026-11-06：模拟局不再跳过发言。以前 `if(G.simMode)return` 让这里排的
         三十多个回调在蒙特卡洛里一个都不执行 —— 背书、沉默判据、talkN、
         证言间关系因此恒 0，推理机制等于没进胜率读数。
         现在模拟局把 push 改成**按同样顺序立即执行**（不排定时器），
         真实对局仍然按时间铺开。没有第二套逻辑，不会漂移。 */
      const push=G.simMode
        ?(fn)=>{agenda.push(fn);   /* 保留长度，m.plan 的排期审计才不会算出负数 */
          try{fn();if(G.simStats)
            G.simStats.discussLines=(G.simStats.discussLines||0)+1;}catch(e){}}
        :(fn)=>agenda.push(fn);
      /* 会议欺骗要先算：说谎者的投票目标要在大厅指控那一轮之前定下来 */
      const sureAcc=cands.find(a=>!a.alien&&bestKnownTarget(a));
      const deception=planAlienDeception(m,cands,sureAcc);
      const bus=planMateBus(m,cands,deception);
      if(bus.frames.length){
        deception.frames.push.apply(deception.frames,bus.frames);
        deception.lines.push.apply(deception.lines,bus.lines);
      }
      if(deception.frames.length)m.ctx.frames=deception.frames;
      /* 人类辩护 / 异形质疑报案者：都在同步段定下来（批量模拟也要统计到）。
         辩护记账也放在这里：批量模拟没有台词排期，但「谁保过谁」必须记上，
         否则翻身份后的回溯追责在 sim 里永远不触发。 */
      const humanDefend=decideHumanDefend(cands);
      if(humanDefend)defenseNote(humanDefend.by,humanDefend.target);
      const alienDoubt=decideAlienDoubt(m,cands);
      if(G.simMode&&SIM_NO_DISCUSS)return;   /* A/B：还原旧模拟口径 */
      if(m.kind==='pre'){
        push(()=>sysSay('第 1 天 · 公开讨论 '+D+' 秒：先认识彼此、报第一站，讨论完直接进入第 1 夜。'));
        for(const a of cands.slice(0,3)) push(()=>say(a.name,alibiLine(a,m)));
        for(const a of cands.slice(3,5)){
          push(()=>{
            const f=alibiOf(a);
            say(a.name,pickLine(a,'pre_route_invite',0,{r:f.room,k:f.task||'任务'}));
          });
        }
        const p1=cands[5]||cands[0], p2=cands[6]||cands[1];
        if(p1&&p2&&p1!==p2){
          push(()=>{
            const f=alibiOf(p2);
            say(p1.name,pickLine(p1,'pre_pair_up',0,{u:p2.name,r:f.room}));
          });
        }
        if(G.me.alive&&!G.me.downed&&!G.spectMode){
          const asker=cands[3]||cands[0];
          push(()=>say(asker.name,pickLine(asker,'ask_player_pre',0,{u:G.me.name})));
        }
        const tail=cands[cands.length-1];
        push(()=>sysSay('提示：异形会拉闸 / 钻管道 / 破坏设备 / 停摆机器人；亲眼看见可以直接在会议里点破。'));
        scheduleLeaderOrders(push);
        pushEndorse(push,cands);
        push(()=>say(tail.name,pickLine(tail,'pre_hype',0,{})));
        if(G.me.alive&&!G.me.downed&&!G.spectMode){
          const q=cands[1]||cands[0];
          push(()=>say(q.name,'对了，'+G.me.name+'，你要是看到管道有人钻，记得先记下是谁。'));
        }
      }else{
        const vi=m.ctx.victimInfo;
        /* 先发制人台词（2026-11-08 用户裁定）：异形要比人类**先指控**。
           ⚠ 同日修订：不再抢在系统播报之前。实测 M5 里三条指控在 624ms 刷出、
             系统播报死者在 2193ms —— 玩家读到的是"还没人报案他们就知道有人出刀"，
             也就是"未卜先知"，机制反噬。现在固定在报案信息之后、人类自述之前，
             仍然满足"比人类先指控"。`FIRST.firstLine` 因此停用。 */
        let openingPushed=false;
        const ob=m.ctx.opening&&m.ctx.opening.by;
        const ot=ob?G.agents[m.ctx.opening.target]:null;
        const openingFn=(ob&&ot)?(()=>{
          if(!ob.alive||ob.downed||!ot.alive)return;
          const l=pickLine(ob,'alien_open_accuse',0,
            {t:ot.name,r:alibiOf(ot).room,when:whenWord()});
          if(l)say(ob.name,l);
          /* 定调传闻：只写 sus，绝不写 known；手上有确证的人免疫构陷。 */
          const ev={kind:'heard_frame_opening',x:0,y:0,room:m.ctx.opening.room,
            conf:0.55,src:'speech',subj:ot.i,by:ob.i};
          for(const w of G.agents){
            if(w===ob||w.alien||!w.alive||w.downed||!w.mind)continue;
            if(w.mind.known&&w.mind.known[ot.i])continue;
            susAdd(w,ot.i,SKSanity.FIRST.wgt*SKSanity.reliaMul(reliaOf(w,ob.i)),
              'heard_frame_opening',ev);
          }
          deliverTestimony(m,ob.i);
          /* 附议者：同一靶子、递减权重（复用 COFRAME 的 extraWgtDecay 口径），
             台词走独立语料池，不把句子写在调用处。 */
          let k=0;
          for(const x of m.ctx.opening.allies){
            if(!x.alive||x.downed)continue;
            k++;
            const el=pickLine(x,'alien_open_echo',0,
              {t:ot.name,r:alibiOf(ot).room,when:whenWord()});
            if(el)say(x.name,el);
            const ew=SKSanity.FIRST.extraWgt*
              Math.pow(SKSanity.FIRST.extraWgtDecay,k-1);
            const ev1={kind:'heard_frame_opening',x:0,y:0,room:m.ctx.opening.room,
              conf:0.45,src:'speech',subj:ot.i,by:x.i,co:k};
            for(const w of G.agents){
              if(w===x||w.alien||!w.alive||w.downed||!w.mind)continue;
              if(w.mind.known&&w.mind.known[ot.i])continue;
              susAdd(w,ot.i,Math.min(SKSanity.HEARD.cap,ew*80*SKSanity.reliaMul(reliaOf(w,x.i))),
                'heard_frame_opening',ev1);
            }
          }
          G.openingHeardN=(G.openingHeardN||0)+1;
        }):null;
        if(m.reporter&&(m.reporter!==G.me||G.spectMode)&&m.reporter.alive&&!m.reporter.downed){
          push(()=>say(m.reporter.name,openingLine(m.reporter,m)));
        }else if(vi){
          /* 报告者是玩家本人时不替玩家编台词：那会在聊天栏里冒出一个"AI 玩家名"，
             说的还是玩家没打过的字。改成系统播报，事实同样来自 victimInfo。
             顺带修掉另一件事——原来这里写死一句"人已经没了/还有呼吸"，
             导致 openingLine 里"先别急着乱投，先救人"那一档永远没有机会说出口。 */
          if(G.spectMode)push(()=>sysSay('在'+vi.room+'发现'+vi.name+'，'+vi.cause+'。'));
          else push(()=>sysSay(G.me.name+' 在'+vi.room+'发现了'+vi.name+'，'+vi.cause+
            (vi.dead?'，人已经没了。':'，还有呼吸——先救人，但动手的人就在我们中间。')));
        }else{
          /* 2026-11-02 用户裁定：**白天回会议室、夜晚远程**。
             白天是真的把所有人传送到中央会议室（dawn() 负责刷位置）并打断任务；
             夜晚则是频道连线，人不离岗。 */
          push(()=>sysSay(m.kind==='day'?'天亮了，全员回中央会议室集合。':'没有尸体，但有人按下了会议铃。'));
        }
        /* 没抢到第一句的先发制人者：紧跟着报案信息把矛头指出来（仍是前几句）。 */
        if(openingFn&&!openingPushed){ push(openingFn); openingPushed=true; }
        if(m.ctx.quick&&m.ctx.quick.age<=10&&m.ctx.quick.reporter!=null){
          const rp=G.agents[m.ctx.quick.reporter];
          const q=cands.find(x=>!x.alien&&((x.mind&&x.mind.sus[m.ctx.quick.reporter])||0)>=0.2);
          /* 措辞（2026-11-02）：被报的人只是**倒地**时不能说"尸体"——那是玩家一眼就能
             看穿的出戏点。`vi.dead` 决定用"尸体"还是"人"。 */
          const deadWord=!(m.ctx.victimInfo&&!m.ctx.victimInfo.dead);
          const bodyW=deadWord?'尸体':'人';
          if(rp&&q)push(()=>say(q.name,pickLine(q,'quick_report_doubt',0,
            {t:rp.name,k:bodyW,r:vi?vi.room:'现场',when:whenWord()})));
        }
        /* 异形也会跟着起哄：同样咬「来太快」的报案者，把水搅浑（只进传闻嫌疑，不写确证） */
        if(alienDoubt)push(()=>say(alienDoubt.by.name,pickLine(alienDoubt.by,
          'alien_frame_reporter',0,{t:alienDoubt.reporter.name,
            k:(m.ctx.victimInfo&&!m.ctx.victimInfo.dead?'人还没凉':'尸体刚热')})));
        /* 2026-11-08：前 3 个自述者**优先人类**。自述是"建立时间线"的公共信息，
           不该被异形包场 —— 实测开局会 10 条里 7 条是异形在报路线。
           2026-11-18 R13.9：但也不能 3 个人**全都只报位置**。实测 40 局里
           `我+时间+舱室` 开头占 29.5%、实质推理只占 33.6%，而 `talkScore` 本来就知道
           谁手上有确证、谁要指控 —— 旧写法把这份排序白白扔掉了。
           现在开场三位按「有确证/准-确证 ≥ 有指控 ≥ 无信息」取人，
           纯自述最多 `SPEECH.alibiOpenMax` 个，人类优先这条（R13.4）仍然生效。 */
        const infoTier=a=>{
          if(a.mind&&a.mind.known&&Object.keys(a.mind.known).length)return 2;
          if(a.mind&&a.mind.almost&&Object.keys(a.mind.almost.foe||{}).length)return 2;
          if(a.accuse!=null||a.suspect!=null||a._retract!=null)return 1;
          return 0;
        };
        const SPE=SKSanity.SPEECH;
        const openMax=Math.min(3,cands.length);
        const alibiCap=Math.max(1,SPE.alibiOpenMax|0);
        const needH=Math.min(SPE.minHumanSpeakers|0,cands.filter(x=>!x.alien).length);
        const speakers=[];
        const takeOpen=a=>{
          if(!a||speakers.length>=openMax||speakers.indexOf(a)>=0)return;
          /* 纯自述在开场就有名额上限 —— 第 3 把椅子不该继续坐"我在哪儿"的人 */
          if(infoTier(a)===0&&
            speakers.filter(x=>infoTier(x)===0).length>=alibiCap)return;
          speakers.push(a);
        };
        /* ① 手上有货的人类先开口（R13.4 的人类优先 + 本条的强度优先） */
        for(const a of cands){ if(!a.alien&&infoTier(a)>0)takeOpen(a); }
        /* ② 人类席位不足 minHumanSpeakers 时，用人类自述补齐（异形不许靠话多占满开场） */
        for(const a of cands){ if(!a.alien&&speakers.filter(x=>!x.alien).length<needH)takeOpen(a); }
        /* ③ 余下的位子给剩下最强的人：`cands` 本身就是 talkScore 序（含 alienBias），
           所以这里不需要再造一套排序，也不会绕过任何一条既有节流。 */
        for(const a of cands)takeOpen(a);
        for(const a of speakers){
          m.ctx.claims.push({a,room:alibiOf(a).room});
          push(()=>say(a.name,alibiLine(a,m)));
        }
        /* 2026-11-08：领袖指令与背书挪到**讨论前段**（刚报完位置）。
           原来排在指控之后，于是投票讨论的尾声全是"跟我到引擎""都别乱跑"
           这类行动指令 —— 玩家要投人了，AI 还在分工，纯噪声。 */
        scheduleLeaderOrders(push);
        pushEndorse(push,cands);
        /* ---- 口供对质（2026-11-05 二组）：把 buildMeetCtx 已经判出来的那一对说出口 ----
           以前只有「伪造别人」的假口供会当场被戳穿，自述位置对不上时只是静默扣分，
           玩家看不到。这里让戳穿的人与被戳穿的人各说一句；台词全走现有语料池
           （doubt_room / alien_dodge / defenseClause），不新增模板、不产生新分数。 */
        const con=m.ctx.contra;
        if(con&&con.w&&con.a&&con.w!==G.me&&con.a!==G.me&&
          con.w.alive&&con.a.alive&&!con.a.downed){
          const tw=SKSanity.alibiTimeWord(con.age);
          push(()=>say(con.w.name,'我'+tw+'在'+con.seen+'看见'+con.a.name+'了。'+
            '你说你在'+alibiOf(con.a).room+'？对不上。'));
          push(()=>say(con.a.name,con.a.alien
            ?pickLine(con.a,'alien_dodge',0,
              {u:(m.ctx.victimInfo?m.ctx.victimInfo.name:'那件事'),r:alibiOf(con.a).room,when:whenWord()})
            :defenseClause(con.a,m)));
        }
        /* ---- 跨会议口供（F6，2026-11-01）：**只记不判** ----
           真人记得「你上次说你在引擎室」。这里只允许把它说出来，
           **绝不产生任何 `sus`**：昨晚在引擎室、今晚在配电室本来就正常，
           再给权重就是又一处量词错误（同 2026-11-01 那条教训）。 */
        for(const a of speakers){
          const al=alibiOf(a);
          const h=(a.mind&&a.mind.claimHist)||[];
          const prev=h.length?h[h.length-1]:null;
          if(prev&&prev.room&&prev.room!==al.room){
            const other=cands.find(x=>x!==a);
            if(other)push(()=>say(other.name,pickLine(other,'claim_recall',0,
              {t:a.name,r:al.room,r2:prev.room,when:whenWord()})));
            (m.ctx.claimNotes=m.ctx.claimNotes||[]).push({who:a.i,prev:prev.room,now:al.room});
            if(G.simStats)G.simStats.claimRecall=(G.simStats.claimRecall||0)+1;
          }
          recordClaim(a,al);
        }
        const asker=cands[3]||cands[0];
        if(G.me.alive&&!G.me.downed&&!G.spectMode){
          push(()=>say(asker.name,pickLine(asker,'ask_player_pre',0,
            {u:G.me.name,r:alibiOf(asker).room,when:whenWord()})));
        }
        const ch=pickChallenge(m.ctx.claims,cands);
        if(ch){
          /* 把"谁质疑了谁"记进会议上下文（只读旁路）：
             门禁由此可以**结构化**地断言对质链路，而不是拿台词字面去猜 ——
             语料扩到上千行之后，钉死某个措辞的断言必然会随机失效。 */
          m.ctx.challenge={by:ch.c.i,target:ch.s.a.i,kind:ch.kind,room:ch.s.room};
          push(()=>say(ch.c.name,challengeText(ch)));
          push(()=>say(ch.s.a.name,respondText(ch,m)));
        }
        /* 认错（2026-11-01）：上一场替一个**已被翻出是异形**的人说过话的人，
           这一场必须自己收回。这条不是写死的台词，是 known 硬覆盖 +
           追责机制自然产生的转折 —— 台词只负责把它说出来。 */
        for(const a of cands){
          const rt=a._retract;
          if(rt==null)continue;
          const t2=G.agents[rt];
          a._retract=null;
          if(!t2||t2.alive)continue;
          push(()=>say(a.name,pickLine(a,'retract',0,{t:t2.name})));
        }
        /* 先发制人的主 liar 与附议者已经由 `openingFn` 说过台词，
           这里从常规指控轮里排除，避免同一句话在会议开头复读两遍。 */
        const openIds=new Set();
        if(m.ctx.opening&&m.ctx.opening.by){
          openIds.add(m.ctx.opening.by.i);
          for(const x of m.ctx.opening.allies)openIds.add(x.i);
        }
        /* R13.9：指控轮的开口人数从写死的 2 提到 `SPEECH.accuseSpeakers`（3）。
           开场自述**本来就带指控尾句**（`alibiLine` 里的 why），所以这里要跳过
           "已经说过他可疑"的人 —— 否则同一个人把同一件事讲两遍，既挤话轮又虚增推理计数；
           排序再加一条"没开过口的优先"，把第三次开口的机会往后分。 */
        const voiced=a=>a.accuse!=null&&!!(a.accuseWhy||evidenceReason(a,a.accuse));
        const accusers=cands.filter(a=>a.accuse!=null&&!openIds.has(a.i)&&!voiced(a)&&
          G.agents[a.accuse]&&G.agents[a.accuse].alive&&a.accuse!==a.i)
          .sort((x,y)=>{
            const sx=(x.alien?0:2)+(x.suspect!=null?2:0)+(x.accuseWhy?1:0)+
              (speakers.indexOf(x)<0?1:0);
            const sy=(y.alien?0:2)+(y.suspect!=null?2:0)+(y.accuseWhy?1:0)+
              (speakers.indexOf(y)<0?1:0);
            return sy-sx;
          }).slice(0,Math.max(1,SPE.accuseSpeakers|0));
        for(const a of accusers){
          /* 说出口的这一刻才把证言发给听众 —— 早投的人正是在这里改票 */
          push(()=>{const l=accuseLine(a,m);if(l){say(a.name,l);deliverTestimony(m,a.i);}});
          /* 情绪写入：被当众指控的人记指控者一笔仇 —— 下次会议他大概率反咬 */
          const tgt3=G.agents[a.accuse];
          if(tgt3&&tgt3.alive)grudgeAdd(tgt3,a.i,0.40);
        }
        /* ---- 低分提醒（2026-11-21）：新机制的发言受体 ----
           手上有 followed（被跟随）/ loot_bullet（目击拿子弹）依据、但未达点名门槛的人，
           会在会上把这件事"提一句"——不指控，只提醒。提醒对听众有影响：
           E 煽动 −8（短期阵营压力，进 T+E 合成 → 投票倾向），不动 T、不算 heard_accuse。 */
        {
          const reminders=[];
          for(const a of cands){
            if(a.accuse!=null||!a.mind||!a.mind.why)continue;
            for(const k in a.mind.why){
              const arr=a.mind.why[k]||[];
              const it=arr[arr.length-1];
              if(it&&(it.kind==='followed'||it.kind==='loot_bullet')){
                reminders.push({a:a,tgt:+k,kind:it.kind});break;
              }
            }
          }
          for(const rm of reminders.slice(0,2)){
            push(()=>{
              const tg=G.agents[rm.tgt];
              if(!tg||!tg.alive||!tg.name)return;
              const pool=rm.kind==='followed'?'followed_me':'loot_bullet_sus';
              say(rm.a.name,pickLine(rm.a,pool,0.5,{t:tg.name}));
              for(const w2 of G.agents){
                if(!w2||!w2.alive||w2.downed||w2===rm.a||w2===tg||!w2.mind)continue;
                emoAdd(w2,rm.tgt,-8,'reminder');
              }
              if(G.simStats)G.simStats.reminders=(G.simStats.reminders||0)+1;
            });
          }
        }
        /* ---- 对质环节（2026-11-01）----
           以前只有开头那一轮 challenge，指控之后就没人再交锋了。
           这里补一次真正的对质：指控者拿被指控者**自己先前的口供**顶他，
           对方必须当场回应 —— 这是真人局里最有戏的一段。 */
        {
          const cfa=accusers.find(a=>G.agents[a.accuse]&&G.agents[a.accuse].alive);
          if(cfa){
            const tg=G.agents[cfa.accuse], rm=alibiOf(tg).room;
            push(()=>say(cfa.name,flavor(cfa,'confront',{t:tg.name,r:rm})));
            push(()=>say(tg.name,flavor(tg,'defend',{t:cfa.name,r:rm,k:alibiOf(tg).task||'任务'})));
          }
        }
        const accused=cands.find(a=>a.accuse!=null&&G.agents[a.accuse]&&G.agents[a.accuse].alive&&
          a.accuse!==a.i&&a!==accusers[0]);
        if(accused)push(()=>say(accused.name,defenseClause(accused,m)));
        /* 有确证的人最后点名：不是"我怀疑"，是"我确定" */
        const sure=sureAcc;
        if(sure)push(()=>{const l=accuseLine(sure,m);if(l){say(sure.name,l);deliverTestimony(m,sure.i);}});
        /* 异形的反驳 / 反咬紧跟在确证之后；真目击者会再顶回去 */
        for(const fn of deception.lines)push(fn);
        /* 异形的伪证同样要"说出口"才算数：和人类走同一条时间线（不对等的话，
           异形的污蔑会在开会瞬间生效，人类的要等台词播完） */
        if(deception.frames.length)push(()=>{
          const seen={};
          for(const f of deception.frames){if(seen[f.by])continue;seen[f.by]=1;deliverTestimony(m,f.by);}
        });
        /* 已认出队友被普通指控时，队友公开辩护（确证反咬链已处理的不重复）。
           但"锁定过他就不会再保他"：谁手里有对他的确证（mind.known），
           就绝不能再开口说他不是异形——那是当场自相矛盾。 */
        const defended=new Set();
        for(const def of cands.filter(x=>x.alien)){
          for(const k in (def.mates||{})){
            const mate=G.agents[+k];
            if(!mate||!mate.alive||mate.downed)continue;
            if(deception.frames.some(f=>f.by===mate.i))continue;
            if(def.mind&&def.mind.known&&def.mind.known[mate.i])continue;
            /* 2026-11-20 态度互斥：大义灭亲（planMateBus 已经把 accuse 指到队友身上）的
               那只异形，绝不能转头又替这个队友辩护 —— 旧写法只查了 mind.known，
               没查 accuse，实测能演出「我刚亲眼看见他钻管道 / 他不是异形别投他」。 */
            if(!canSupport(def,mate.i))continue;
            const accuser=cands.find(x=>x!==mate&&x.accuse===mate.i);
            if(accuser&&!defended.has(mate.i)){
              defended.add(mate.i);
              stanceMark(def,mate.i);
              for(const w of G.agents){
                if(w.alien||!w.alive||w.downed||!w.mind)continue;
                if(w.mind.known&&w.mind.known[mate.i])susAdd(w,def.i,2,'defended_suspect');
              }
              defenseNote(def,mate);
              push(()=>say(def.name,'我'+whenWord()+'在'+alibiOf(def).room+'，'+mate.name+
                '不是异形，别投他。'));
              trustAdd(mate,def.i,SKSanity.GRATITUDE.defended);
              break;
            }
          }
        }
        /* 人类也会替人说话（2026-10-31）：只替人类、且自己手上没有对他确证的人辩护，
           不再让「辩护」变成异形专属行为 */
        if(humanDefend){
          /* 主动保人的话术（2026-11-03 内联池迁移）：这是 game.js 里**最后一处**数组式
             台词池。搬走之后门禁按源码扫描钉住「不许再把句子写在调用处」。 */
          /* 2026-11-20：辩护也是公开支持，记进台账，后文「跟票 / 收尾」就不会再点名他。 */
          stanceMark(humanDefend.by,humanDefend.target.i);
          push(()=>say(humanDefend.by.name,pickLine(humanDefend.by,
            /* 同上（2026-11-18）：「先别投他，他昨晚就在{r}干活」——
               辩护者没在别的舱室见过他，就不许报那个舱室。 */
            roomSafePool('human_defend',humanDefend.by,!!seenRoomOf(humanDefend.by,humanDefend.target.i)),0,
            {t:humanDefend.target.name,r:seenRoomOf(humanDefend.by,humanDefend.target.i)||'',
             when:whenWord()})));
          /* 情绪写入：被当众保下的人记辩护者一笔恩 —— 之后更愿意跟他的票 */
          trustAdd(humanDefend.target,humanDefend.by.i,SKSanity.GRATITUDE.defended);
          /* 元推理记账：被保的人日后翻出是异形 → 保他的人要被回溯算账（F2） */
          defenseNote(humanDefend.by,humanDefend.target);
        }
        let supporter=null;
        if(accusers.length){
          const a0=accusers[0],tgt=G.agents[a0.accuse];
          /* 2026-11-20 态度互斥：跟票 = 公开指控，本场已经替这个目标说过话的人不跟。 */
          const pool=cands.filter(x=>x!==a0&&x!==tgt&&x.suspect==null&&x.accuse==null&&
            x.alive&&!x.downed&&!x.alien&&(x.mind?x.mind.alert:0)>=0.25&&
            canAccuseStance(x,tgt.i));
          /* 跟票概率随性格：社交的人容易被带着走，谨慎的人更爱弃权（2026-10-31） */
          const follower=pool[Math.floor(Math.random()*pool.length)];
          if(pool.length&&Math.random()<SKTrait.C.followChance(follower)){
            supporter=follower;
            supporter.accuse=tgt.i;
            push(()=>say(supporter.name,pickLine(supporter,'follow_accuse',0,
              {t:tgt.name,u:a0.name,when:whenWord()})));
          }
        }
        /* 第二轮：再追一个没被问到的人，避免 60 秒里只有前三位开口 */
        const extra=cands.find(x=>!speakers.includes(x)&&x!==asker);
        if(extra){
          push(()=>{
            const f=alibiOf(extra);
            say(extra.name,pickLine(extra,'extra_self',0,
              {r:f.room,k:f.task?('修'+f.task):'',u:vi?vi.name:'出事的人',when:whenWord()}));
          });
        }
        const closer=cands[cands.length-1];
        push(()=>{
          const target=closer.accuse!=null?G.agents[closer.accuse]:null;
          /* 2026-11-20 态度互斥：收尾点名 = 公开指控。本场已经替他说过话的人，
             这里只能落到「弃权」那一档，不许反口。 */
          const flip=!!(target&&target.alive&&!canAccuseStance(closer,target.i));
          if(target&&target.alive&&!flip){
            say(closer.name,pickLine(closer,'closer_accuse',0,{t:target.name}));
          }else if(vi){
            closer._abstain=true;
            /* 弃权的人仍可能点名问玩家 —— 只有非旁观、玩家还活着才带上那句 */
            say(closer.name,pickLine(closer,'abstain_evidence',0,{r:vi?vi.room:'现场'})+
              /* 弃权的人仍可能点名问玩家；旁观模式下不替玩家搭话 */
              (G.me.alive&&!G.me.downed&&!G.spectMode&&Math.random()<0.5?
                ' '+pickLine(closer,'ask_player_pre',0,{u:G.me.name}):''));
          }else{
            closer._abstain=true;
            say(closer.name,pickLine(closer,'abstain_nobody',0,{r:alibiOf(closer).room}));
          }
        });
      }

      /* 均匀铺满讨论窗口：行与行间隔最多 2.6 秒，最少 1.2 秒；
         内容提前讲完后用系统提示补空档，避免"开头 7 秒热闹、剩下 50 秒死寂"。 */
      const t0=520;
      const step=Math.min(1600,Math.max(1000,(endAt-t0)/Math.max(1,agenda.length-1)));
      if(!G.simMode)agenda.forEach((fn,i)=>meetLater(m,t0+i*step+Math.random()*160,fn));
      const lastAt=t0+step*(agenda.length-1);
      /* 2026-11-08：后段补位加密。原来每 9 秒一次、且一半是系统行，
         实测冷场最长 18 秒（M5 18001ms）。现在按 SPEECH.nudgeGapMs（5 秒）
         铺满，并且补位优先找**本场发言最少的人类** —— 既填空档，也顺手把
         异形占比压下来。 */
      const nudges=[];
      const nGap=Math.max(3000,SKSanity.SPEECH.nudgeGapMs||5000);
      for(let tn=lastAt+3200;tn<endAt-1400;tn+=nGap){
        nudges.push(Math.round(tn));
        if(G.simMode)continue;          /* 模拟局只算审计数值，不排空档台词 */
        {
          /* 空档里让 AI 主动接话：优先引用玩家刚才自述的位置；
             发言者挑本场话最少的**人类**，避免补位又被异形吃掉。
             2026-11-08：系统"剩余 N 秒"不再占补位槽（那会让相邻 AI 发言
             被一条系统行隔成 10 秒），改成单独排在固定剩余点上。 */
          meetLater(m,tn,()=>{
            const poolH=cands.filter(x=>!x.alien);
            const src=poolH.length?poolH:cands;
            /* 避开"上一个说话的人"：sayStreakOK 会挡掉同人连说，
               如果补位又选了他，这条就静默丢失 → 出现 11 秒空洞。 */
            const lastWho=(m.lines&&m.lines.length)?m.lines[m.lines.length-1].who:null;
            let a=null;
            for(const x of src){
              if(x.name===lastWho)continue;
              if(!a||(x.talkN||0)<(a.talkN||0))a=x;
            }
            if(!a)a=src[0];
            const cr=m.ctx&&m.ctx.playerClaimRoom;
            const meSaid=((m.ctx.playerSays||[]).length>0);
            const canAsk=!!(G.me&&G.me.alive&&!G.me.downed&&!G.spectMode);
            /* 2026-11-08：点名玩家后给一次追问台阶。原来点名完就断线，
               玩家不接话整场就冷在那里。 */
            if(canAsk&&!meSaid&&!m.ctx.askedPlayer){
              m.ctx.askedPlayer=1;
              say(a.name,pickLine(a,'ask_player_pre',0,{u:G.me.name}));
            }else if(canAsk&&!meSaid&&m.ctx.askedPlayer&&!m.ctx.playerSilentSaid){
              m.ctx.playerSilentSaid=1;
              say(a.name,pickLine(a,'player_silent',0,{u:G.me.name}));
            }else if(cr)say(a.name,pickLine(a,'nudge_player_claim',0,
              {u:G.me.name,r:roomNameById(cr)}));
            else say(a.name,pickLine(a,'pre_ask_more',0,
              {r:alibiOf(a).room,when:whenWord()}));
          });
        }
      }
      /* 系统节奏提示单独排：剩余 30/20/10 秒各一次，不占 AI 补位槽。
         以前混在 nudge 序列里，一条系统行会把相邻两条 AI 发言隔成 10 秒。 */
      if(!G.simMode){
        for(const left of [30000,20000,10000]){
          const at=endAt-left;
          if(at>lastAt+1500)meetLater(m,at,()=>sysSay(
            '自由讨论 · 剩余 '+Math.max(0,Math.round(m.t))+' 秒 · 输入框发言可直接追问'));
        }
      }
      /* 排期审计：门禁用它确认「讨论内容真的覆盖到结束前」 */
      m.plan={kind:m.kind,discuss:D,t0:Math.round(t0),step:Math.round(step),
        n:agenda.length,lastAt:Math.round(lastAt),endAt:Math.round(endAt),nudges,
        lastScheduled:Math.round(Math.max(lastAt,nudges.length?nudges[nudges.length-1]:0,endAt))};
      if(!G.simMode)meetLater(m,endAt,()=>{
        /* 讨论里没被说到的证言在这里补发：不改变"最终听到什么"，
           只保证它发生在投票之前（与旧版集合一致） */
        deliverTestimony(m,null);
        if(m.kind==='pre')sysSay('讨论结束，进入第 1 夜。');
        else sysSay('讨论时间到，进入投票。');
      });
    }
    /* ---------------- 玩家发言 → 槽位解析 ----------------
       把自由文本拆成「提到的人 / 舱室 / 指控 / 投票 / 是否否认 / 自述位置」，
       再用这些槽位生成 AI 回应：时间线对质、当场辩护、附和确证、追问证据。
       纯本地规则，不接模型；关键词只做槽位抽取，不做语义理解。 */
    /* 方案 A 第三批：ROOM_WORDS / CN_SEAT 真源在 js/t2/decision.js#SKT2Decision，本文件不再定义。 */
    /* 找一个能替某人作证的证人（只用于台词，不改变判定）—— 该包装从未被调用，
       台词现取一律走 seenNames()，已删。 */
    function playerTalk(text){
      const m=G.meet;
      if(!m||m.phase!=='discuss')return;
      const cands=G.agents.filter(a=>a.alive&&!a.downed&&a!==G.me);
      if(!cands.length)return;
      const sl=parseSpeech(text);
      m.ctx.playerSays=m.ctx.playerSays||[];
      m.ctx.playerSays.push({t:evNow(),slots:sl});
      if(sl.accuse!=null){
        m.ctx.playerAccuse=sl.accuse;
        /* 玩家公开点名写进 ctx.lead（与 AI 同口径）。旧实现只写 playerAccuse 供回放，
           追责读 ctx.lead，玩家便永远按"普通跟票"处理，拿不到 leadMul/wrong_accuse/grudge。 */
        if(m.ctx.lead[sl.accuse]==null)m.ctx.lead[sl.accuse]=G.me.i;
      }
      if(sl.vote!=null)m.ctx.playerVote=sl.vote;
      if(sl.where)m.ctx.playerClaimRoom=sl.where;
      /* 情绪层（2026-10-31）：玩家说的每句话都在 AI 心里留痕 ——
         被你指控/投票的记你一笔仇（下次会议大概率反咬你），
         被你点名「不是异形 / 别投他」的记你一笔恩（更愿意跟着你投）。
         这是「发言影响 AI」的核心通道：嘴上赢不了的人，票上会输。 */
      if(sl.accuse!=null){
        const t=G.agents[sl.accuse];
        if(t&&t.alive)grudgeAdd(t,0,0.45);
      }
      if(sl.vote!=null){
        const t=G.agents[sl.vote];
        if(t&&t.alive)grudgeAdd(t,0,0.30);
      }
      if(/不是异形|别投|我保|他没错|不可能是他/.test(text)){
        for(const a of cands){
          if(!a.alien&&a.alive&&a.name&&text.indexOf(a.name)>=0)trustAdd(a,0,0.40);
        }
      }
      const vi=m.ctx.victimInfo;
      /* 「不是我」的回应（2.5D 原块）：有人接受，有人追问。
         抽成局部函数是因为「不是我 + 我在X」同时命中 where 与 deny 两个槽：
         旧写法先走 where 分支并 return，否认永远得不到否认类回应。 */
      const denyReply=()=>{
        const press=cands.find(w=>w.alien||(G.me&&envEstimate(w,G.me.i).score>=0.3));
        if(press){
          const where=vi?vi.room:'案发那会儿';
          meetLater(m,600+Math.random()*500,()=>say(press.name,pickLine(press,
            'press_deny',0,{r:where,when:whenWord()})));
        }else{
          const resp=pickResponder(m,cands);
          meetLater(m,600+Math.random()*500,()=>say(resp.name,
            pickLine(resp,'ack_short',0,{})));
        }
      };

      /* 1) 时间线对质：玩家自称在哪，但某个 AI 记得在别处见过他 → 当场拆穿。
         2026-11-01 修量词：只比玩家口供所指时段（"刚才" 20 秒 / "一直" 整夜 /
         没说时段按 45 秒），且窗口内有一条对得上就不拆穿 —— 旧写法会拿
         30 秒前的旧位置去否定玩家现在的口供。 */
      let challenger=null,conflict=null,conflictAge=0;
      if(sl.where){
        /* 2026-11-18 用户报「玩家自证地点完全不成立，老是说十几秒前看到你在哪」：
           旧口径在玩家没指明时段时用 ALIBI.window（45 秒）核对 —— 而人从引擎室
           走到医疗间再开口，路上被瞥见的那一眼就足以被判"说谎"。三条收紧：
             ① 未指明时段 → 按「刚才」口径（ALIBI.recent=20 秒），不再用 45 秒兜底；
             ② 至少**两条**不匹配记录才判矛盾 —— 单次瞥见可能是路过、背光或看错；
             ③ 玩家自己说「整晚都在 X」时仍按全夜核（他把话说满了，该被抓）。 */
        const win=claimWindow(sl.when||'recent');
        /* 玩家自己说「一整晚都在 X」= 把话说满了：窗口是全夜，单条目击就足以反驳；
           「刚才」口径才要求两条（人可能是刚走过来）。 */
        const fullNight=sl.when==='night';
        for(const w of cands){
          if(w.alien||!w.mind)continue;
          const r=checkAlibi(w,0,sl.where,win.t0,win.t1,win.tRef);
          if(r.checked===0||r.match||(!fullNight&&r.mismatched<2))continue;
          susAddContradiction(w,0,SKSanity.MAPPING.contradiction,'contradiction_player',r.evidence);
          challenger=w;conflict=r.evidence;conflictAge=r.age;break;
        }
      }
      if(challenger&&conflict){
        const roomClaim=roomNameById(sl.where),roomSeen=roomNameById(conflict.room);
        const tw=SKSanity.alibiTimeWord(conflictAge);
        meetLater(m,650+Math.random()*400,()=>say(challenger.name,pickLine(challenger,
          'challenge_player',0,{u:G.me.name,r:roomClaim,r2:roomSeen,when:tw})));
        return;
      }

      if(sl.heardShot){const hs=sl.heardShot,rm=hs.room&&M.rooms.find(r=>r.id===hs.room),hx=rm?rm.rect[0]+rm.rect[2]/2:0,hy=rm?rm.rect[1]+rm.rect[3]/2:0;
        for(const w of cands)SKT2AI.playerHeard(w,hs.target,hs.room,G.me.i,hx,hy,EV_W.heard_shot*0.4);}

      /* 2) 玩家提供的直接证据：先当"传闻"记下，绝不写成 known。
         有确证的人公开支持；没有确证的人只加少量 heard_claim 嫌疑；
         如果听众的时间线与玩家声称的现场冲突，反过来怀疑玩家（contradiction_claim）。 */
      if(sl.claim){
        const t=G.agents[sl.claim.target];
        if(!t||!t.alive||t.downed)return;
        /* 会议内去重（2026-11-18 用户裁定）：同一场会议里对同一个人重复同一类
           「亲眼看见」，第二次起只是**重申**，不再结算。
           这是堵「玩家一直按同一个按钮 = 操控全场选票」的那一刀：原实现每按一次就对
           全场每个听众各加 0.24~0.30 嫌疑分、各灌一条传闻，还会多拉一个人类 AI
           跟着公开指控 —— 连点十来下，任何人的票都能被攒出去，等于把社交推理压成一个按键。
           真人把同一句话讲五遍，听众的信服度不会线性涨五倍。
           台词本身照发（`say` 已经把这句播出去了），玩家仍然想说什么就说什么。 */
        if(m.ctx&&m.ctx.playerClaims&&
          m.ctx.playerClaims.some(c=>c.target===t.i&&c.kind===sl.claim.kind)){
          toast('这句话你这场已经说过了 —— 大家听见了，但不会因此再信一次');
          return;
        }
        /* “在医疗间/走廊钻管道”是物理上不可能的口供：那里没有管道口。
           不把它算成目标的证据，反过来怀疑编造者（玩家也适用）。 */
        if(sl.claim.kind==='saw_pipe'&&sl.claim.room&&!isPipeRoom(sl.claim.room)){
          const rn=roomNameById(sl.claim.room);
          const ev={kind:'impossible_claim',x:G.me.x,y:G.me.y,room:sl.claim.room,
            t:evNow(),conf:0.3,src:'speech'};
          for(const w of cands){
            if(w.alien||!w.mind)continue;
            susAdd(w,0,SKSanity.MAPPING.impossibleClaim,'impossible_claim',ev);
          }
          const speaker=cands.find(w=>!w.alien&&w.mind);
          if(speaker)meetLater(m,650+Math.random()*400,()=>say(speaker.name,
            pickLine(speaker,'impossible_pipe',0,{r:rn})));
          return;
        }
        m.ctx.playerClaims.push({t:evNow(),target:t.i,kind:sl.claim.kind,
          room:sl.claim.room||null});
        m.ctx.playerAccuse=t.i;
        if(m.ctx.lead[t.i]==null)m.ctx.lead[t.i]=G.me.i;   /* 玩家的"亲眼目击"同样算带节奏 */
        const kindName={saw_pipe:'钻管道',saw_red:'身上带着红光',saw_knife:'出刀',
          saw_shot:'开枪',saw_sabotage:'破坏设备',saw_bot:'停摆机器人',saw_breaker:'拉闸'}[sl.claim.kind]||'动手';
        /* 读心清零（2026-11-05）：挑「当众硬指认过 t 的人」，不再翻 w.mind.known。 */
        const solidAcc=pubSolidAccusers(t.i);
        const knownW=cands.find(w=>w!==t&&!w.alien&&solidAcc.indexOf(w.i)>=0);
        /* 同一个量词错误（2026-11-01 一并修）：旧写法取第一条不匹配的记录，
           就可能用 30 秒前的旧位置否定玩家现在提供的证据。 */
        let caught=null;
        if(!knownW&&sl.claim.room){
          const win=claimWindow(sl.when);
          for(const w of cands){
            if(w.alien||!w.mind||bestKnownTarget(w))continue;
            const r=checkAlibi(w,t.i,sl.claim.room,win.t0,win.t1,win.tRef);
            if(r.checked===0||r.match)continue;
            caught={w:w,e:r.evidence,seen:r.evidence.room,age:r.age}; break;
          }
        }
        if(caught){
          susAddContradiction(caught.w,0,SKSanity.MAPPING.contradiction,'contradiction_claim',caught.e);
          const tw=SKSanity.alibiTimeWord(caught.age);
          meetLater(m,600+Math.random()*400,()=>say(caught.w.name,
            G.me.name+'，你说'+t.name+'在'+roomNameById(sl.claim.room)+'？我'+tw+'在'+
            roomNameById(caught.seen)+'看见他了，对不上。'));
          return;
        }
        const weight={saw_pipe:0.26,saw_red:0.24,saw_knife:0.30,
          saw_shot:0.16,saw_sabotage:0.22,saw_bot:0.20,saw_breaker:0.12}[sl.claim.kind]||0.2;
        /* 2026-11-05 二组：玩家当众说的证词也按「当时几人听见」抽样，
           不再是全场同一个增量。 */
        const hearers=cands.filter(w=>w!==t&&w.mind&&!bestKnownTarget(w));
        const cbase=witnessCtxMul(t.x,t.y,hearers.length);
        for(const w of hearers){
          const ev={kind:'heard_claim',claimKind:sl.claim.kind,x:0,y:0,
            room:sl.claim.room||null,conf:0.5,src:'speech',subj:t.i,
            by:(G.me?G.me.i:null)};
          const wg=weight*Math.max(0.72,Math.min(1.10,cbase*(0.94+Math.random()*0.12)));
          evPush(w,ev);
          susAdd(w,t.i,Math.min(SKSanity.HEARD.cap,wg*80),'heard_claim',ev);
          /* 2026-11-18：玩家的当众证词也要进听众的整局滑窗（R11.7）——
             它既是"我听过他说几次"的记账，也是扩散追责读的那条频率依据。
             以前这里直接写 mem 就完了，玩家带节奏在 AI 心里不留次数痕迹。 */
          pushHeard(w,{by:(G.me?G.me.i:null),tgt:t.i,ev},wg);
        }
        const follower=cands.find(w=>w!==t&&!w.alien&&w.mind&&w.accuse==null&&
          w.mind.alert>=0.25);
        if(follower){
          follower.accuse=t.i;
          meetLater(m,900+Math.random()*400,()=>say(follower.name,
            pickLine(follower,'follow_accuse',0,{t:t.name,u:G.me.name,when:whenWord()})));
        }
        if(knownW){
          const k=knownW.accuseWhy, rm=evRoomName(k);
          const act=k.kind==='saw_pipe'?'钻管道':(k.kind==='saw_knife'?'出刀':
            (k.kind==='saw_shot'?'开枪':(k.kind==='saw_red'?'身上带着红光':'破坏了设备')));
          meetLater(m,600+Math.random()*400,()=>say(knownW.name,
            pickLine(knownW,'known_endorse_player',0,{u:G.me.name,t:t.name,r:rm,k:act})));
        }
        meetLater(m,650+Math.random()*500,()=>say(t.name,pickLine(t,'player_claim_deny',0,
          {u:G.me.name,k:kindName,r:alibiOf(t).room,when:whenWord()})));
        return;
      }

      /* 3) 玩家公开为某人作证：被保的人回应，怀疑他的人追问证据（不加减嫌疑分） */
      if(sl.support!=null){
        const t=G.agents[sl.support];
        if(!t||!t.alive||t.downed)return;
        m.ctx.playerSupport=t.i;
        /* 读心清零（2026-11-05）：谁最可能追问，由**他自己**从可见线索估出来的分数决定，
           不再读他的私有 sus。 */
        const skeptic=cands.find(w=>w!==t&&!w.alien&&w.alive&&envEstimate(w,t.i).score>=0.3);
        if(skeptic){
          meetLater(m,600+Math.random()*400,()=>say(skeptic.name,
            pickLine(skeptic,'skeptic_ask',0,{u:G.me.name,t:t.name,
              r:alibiOf(skeptic).room,when:whenWord()})));
        }else{
          meetLater(m,600+Math.random()*400,()=>say(t.name,pickLine(t,
            'player_support_thanks',0,{u:G.me.name,r:alibiOf(t).room,when:whenWord()})));
        }
        return;
      }

      /* 4) 玩家点名指控：被点的人辩护；有同款确证的人直接站队 */
      if(sl.accuse!=null){
        const t=G.agents[sl.accuse];
        if(!t||!t.alive||t.downed)return;
        const solidSame=pubSolidAccusers(t.i);
        const sameKnown=cands.find(w=>w!==t&&!w.alien&&solidSame.indexOf(w.i)>=0);
        if(sameKnown){
          const k=sameKnown.accuseWhy;
          const rm=evRoomName(k);
          const act=k.kind==='saw_pipe'?'钻了管道':(k.kind==='saw_knife'?'出刀':
            (k.kind==='saw_red'?'身上带着刚出刀的红光':'破坏了设备'));
          meetLater(m,600+Math.random()*500,()=>say(sameKnown.name,
            '我同意'+G.me.name+'。'+t.name+'在'+rm+act+'，我亲眼看见的——他就是异形。'));
          return;
        }
        /* 辩护走语料池（2026-11-01）：按性格选 hot/cold，房间名由 alibiOf 注入 */
        meetLater(m,650+Math.random()*450,()=>say(t.name,
          flavor(t,'defend',{t:G.me.name,r:alibiOf(t).room,k:alibiOf(t).task||'任务'})));
        const bw=cands.find(w=>w!==t&&!w.alien&&w.alive&&envEstimate(w,t.i).score>=0.4);
        if(bw)meetLater(m,1500,()=>say(bw.name,flavor(bw,'call',{t:t.name})));
        return;
      }

      /* 3) 玩家自述位置（无冲突）：在场的人可以作证或反问。
         若同一句里还有「不是我」，先按否认回应 —— 否则「不是我，我在X」
         会被当成普通自述，AI 从头到尾没接否认。时间线拆穿仍在上面先跑。 */
      if(sl.where){
        if(sl.deny){ denyReply(); return; }
        const there=cands.find(w=>!w.alien&&w.nRoom===sl.where&&
          !(w.mind&&w.mind.seenT&&w.mind.seenT[0]&&evNow()-w.mind.seenT[0]<8));
        if(there){
          const rn=roomNameById(sl.where);
          meetLater(m,600+Math.random()*500,()=>say(there.name,
            flavor(there,'ask',{t:G.me.name,r:rn})));
        }else{
          const rn=roomNameById(sl.where);
          const resp=pickResponder(m,cands);
          meetLater(m,600+Math.random()*500,()=>say(resp.name,
            flavor(resp,'identity',{r:alibiOf(resp).room,k:alibiOf(resp).task||'任务'})));
        }
        return;
      }

      /* 4) 玩家投票：有警觉的人可以跟票，零证据的人不跟（规则不允许无证据投票） */
      if(sl.vote!=null){
        const t=G.agents[sl.vote];
        if(!t||!t.alive||t.downed)return;
        const follower=cands.find(w=>w!==t&&!w.alien&&w.mind&&w.mind.alert>=0.25&&w.accuse==null);
        if(follower){
          follower.accuse=t.i;
          meetLater(m,600+Math.random()*500,()=>say(follower.name,
            '我跟'+G.me.name+'一票，'+t.name+'得给个说法。'));
        }else{
          const resp=pickResponder(m,cands);
          meetLater(m,600+Math.random()*500,()=>say(resp.name,
            G.me.name+'，你要投'+t.name+'？先说说你看到了什么，我不跟没证据的票。'));
        }
        return;
      }

      /* 5) 玩家否认（没有自述位置）：有人会接受，有人会追问 */
      if(sl.deny){
        denyReply();
        return;
      }

      /* 6) 兜底：任务 / 进度 / 看见谁 */
      const a=pickResponder(m,cands);
      meetLater(m,600+Math.random()*600,()=>{
        const f=alibiOf(a);
        let line;
        if(/在哪|哪里|位置|哪边/.test(text)){
          line='我在'+f.room+(f.task?('，把'+f.task+'搞定了'):'')+'。'+
            (f.witnesses[0]?('路上碰到'+f.witnesses[0].name+'。'):'');
        }else if(/谁|怀疑|投|凶手/.test(text)){
          if(a.accuse!=null)line='我怀疑'+nameOf(a.accuse)+'。'+
            (a.suspect!=null?'我亲眼看见的。':'他的说法对不上。');
          else line='我还没定。'+(vi?('我更在意'+vi.name+'倒下的那会儿，谁在'+vi.room+'。'):'你先说说你看到了什么。');
        }else if(/任务|修|进度/.test(text)){
          line='我修了'+a.tIdx+'个，还剩'+Math.max(0,4-a.tIdx)+'个。'+
            (a.doing>0?'正在赶下一个。':'刚跑完一段路。');
        }else if(/看见|看到|发现/.test(text)){
          const seen=seenNames(a,{aliveOnly:true});
          line=seen.length?('我看见'+seen[0].name+'在'+f.room+'附近。'):'我这一路没碰上人。';
        }else{
          line='「'+String(text).slice(0,20)+'」我记下了。'+
            (vi?('现在最要紧的是'+vi.name+'那条线，谁最后见过他？'):'你继续说，我听着。');
        }
        say(a.name,line);
      });
    }
    /* 会议模板：生成一句一定会被 parseSpeech 识别的标准句 */
    /* 玩家点模板发出去的句式（2026-11-03 修文案 bug）：
       旧版每条都带一个多余空格、且"我在X"缺动词，读起来像没说完
       （调研报告 P2：`我今晚在 中央会议室`）。parseSpeech 靠关键词正则识别，
       不依赖空格，所以这里可以放心写成完整口语。 */
    /* 模板清单是「按钮 / 生成器 / 门禁」的唯一口径：新增一类必须三处同批，
       否则会出现按钮点了却生成空串、或门禁只测到旧模板的情况。 */
    const MEET_TPL_KINDS=['accuse','vote','support','wronglead','grateful','pipe','red','knife',
      'sabotage','bot','breaker','where','deny'];
    /* 时段只作用于**口供类**（我在… / 不是我）：parseSpeech 的 when 槽只有
       recent / night 两档，证据句是点事件，不带时段。
       · recent → 刚才，claimWindow 只核对 ALIBI.recent 窗口；
       · night  → 一整晚，核对整夜；
       · 空     → 沿用原句，45 秒默认窗口（不擅自扩大玩家没声称的时段）。 */
    function meetTemplateText(kind,t,roomId,when){
      const tag=t?tagName(t):'';
      const rn=roomId?roomNameById(roomId):'';
      /* 默认时段（没选）一律说「我刚才在」：whenWord() 可能返回"十几秒前/半分钟前"，
         那既不像人在自证、也要求解析端多认一批变体。模板只说最常见的那句。 */
      const lead=when==='recent'?'我刚才在'
        :(when==='night'?'我一整晚都在':'我刚才在');
      if(kind==='where'){
        /* P2-3：玩家没选舱室时用**他此刻真正所在的舱室**，不再用 '走廊' 兜底 ——
           "我一整晚都在走廊干活"如果人其实在引擎室，就是一句自己都圆不回来的假话。 */
        const here=rn||roomNameById(roomIdAt(G.me.x,G.me.y));
        return lead+(here||'舱里')+'干活'+(when==='night'?'，手都没停过':'');
      }
      if(kind==='deny'){
        if(!rn)return '不是我';
        return '不是我，'+lead+rn+(when==='night'?'，哪儿也没去':'');
      }
      if(!t)return '';
      if(kind==='accuse')return '我怀疑'+tag+'，先说给大伙听';
      if(kind==='vote')return '这票我投'+tag;
      if(kind==='support')return '我可以为'+tag+'作证，他干的是正经事';
      /* R12.7 / R12.8 的玩家侧口径（2026-11-18）：AI 现在会用"记仇 / 感恩 / 信誉"
         给理由，玩家也必须能说同样的话。句式刻意命中 parseSpeech 的既有词槽
         （"怀疑"→accuse 记仇；"我保"→背书记恩），不新增解析字段，两边同一条链。 */
      if(kind==='wronglead')return '我怀疑'+tag+'，他反复带节奏，话不能信';
      /* 必须含**连续**的"作证"两字：parseSpeech 的 support 词槽是 /作证/，
         "作过证"中间多一个字就匹配不上，会被当成普通发言。 */
      if(kind==='grateful')return '上次我为'+tag+'作证，这次他的说法对不上';
      const at=rn?('，就在'+rn):'';
      if(kind==='pipe'){
        /* 没有管道口的舱室不能生成"在配电室钻管道"：地点直接省略。 */
        return '我亲眼看见'+tag+' 钻管道'+(rn&&isPipeRoom(roomId)?at:'');
      }
      if(kind==='red')return '我亲眼看见'+tag+' 身上有红光'+at;
      if(kind==='knife')return '我亲眼看见'+tag+' 出刀'+at;
      if(kind==='sabotage')return '我亲眼看见'+tag+' 破坏设备'+at;
      if(kind==='bot')return '我亲眼看见'+tag+' 把机器人停摆'+at;
      if(kind==='breaker')return '我亲眼看见'+tag+' 拉闸'+at;
      return '';
    }
    function syncMeetTemplates(){
      if(SIM_RUN)return;
      const box=document.getElementById('m-tpl'); if(!box)return;
      const m=G.meet;
      const can=!!(m&&m.phase==='discuss'&&G.me.alive&&!G.me.downed&&!G.spectMode);
      box.classList.toggle('hide',!can);
      if(!can)return;
      const sel=document.getElementById('m-tpl-target');
      if(sel){
        /* 同一场会议内保留上次选择；换了一场会议必须回到占位，不能把上一场
           选中的对象带过来（否则"先选对象"永远不会触发，手快点错还会误指控）。 */
        const old=(sel.__meetSeq===m.seq)?sel.value:'';
        sel.__meetSeq=m.seq;
        sel.innerHTML='';
        /* T6（2026-11-05）：默认必须是"未选择"，不能默认选中第一个活人 ——
           手快点「怀疑」会凭空指控 02，且玩家往往没注意到选的是谁。 */
        const none=document.createElement('option');
        none.value='';none.textContent='— 选择对象 —';
        sel.appendChild(none);
        for(const a of G.agents){
          if(!a.alive||a===G.me)continue;
          const op=document.createElement('option');
          op.value=String(a.i);op.textContent=tagName(a);
          sel.appendChild(op);
        }
        if(old&&G.agents[+old]&&G.agents[+old].alive&&(+old)!==G.me.i)sel.value=old;
        else sel.value='';
      }
      const roomSel=document.getElementById('m-tpl-room');
      if(roomSel){
        if(!roomSel.options.length){
          const none=document.createElement('option');
          none.value='';none.textContent='不指定舱室';roomSel.appendChild(none);
          for(const r of M.rooms){
            const op=document.createElement('option');
            op.value=r.id;op.textContent=r.name;roomSel.appendChild(op);
          }
          const cor=document.createElement('option');
          cor.value='corridor';cor.textContent='走廊';roomSel.appendChild(cor);
        }
        /* 舱室默认必须是"不指定"（2026-11-11）：旧写法默认填玩家当前舱室，
           「看见出刀」会悄悄生成"就在玩家现在这间"——玩家没声称的地点被
           写进证词，AI 拆谎时就成了自己给自己挖的坑。
           同一场会议内保留选择，换场回到占位。 */
        const oldRoom=(roomSel.__meetSeq===m.seq)?roomSel.value:'';
        roomSel.__meetSeq=m.seq;
        roomSel.value='';
        if(oldRoom&&Array.from(roomSel.options).some(o=>o.value===oldRoom))
          roomSel.value=oldRoom;
      }
      const whenSel=document.getElementById('m-tpl-when');
      if(whenSel){
        const oldWhen=(whenSel.__meetSeq===m.seq)?whenSel.value:'';
        whenSel.__meetSeq=m.seq;
        whenSel.value=(oldWhen==='recent'||oldWhen==='night')?oldWhen:'';
      }
    }
    /* ---------------- 玩家发言冷却（2026-11-18 用户裁定）----------------
       口径：**每次发送 2 秒冷却，冷却期间发言框与发送按钮置灰**。
       以前是"限制藏在代码里"——`sayStreakOK` 把玩家的句子静默丢掉，而 `playerTalk`
       照跑，玩家看到的是"没人理我 / 我那句没出现"。现在把限制搬到明面上：
       冷却中根本发不出去，输入框标题直接写还剩多少秒。 */
    const SAY_CD_MS=2000;
    let _sayCDUntil=0,_sayCDTick=null,_sayCDWarned=false;
    function paintSayCD(){
      const inp=document.getElementById('m-text'),btn=document.getElementById('m-send');
      if(!inp||!btn)return;
      const m=G.meet;
      const canAct=!!(m&&m.phase==='discuss'&&G.me.alive&&!G.me.downed&&!G.me.detained&&!G.spectMode);
      const left=Math.max(0,_sayCDUntil-performance.now());
      const lock=!canAct||left>0;
      inp.disabled=lock; btn.disabled=lock;
      inp.placeholder=!canAct?'当前不能发言'
        :(left>0?('发言冷却 '+(left/1000).toFixed(1)+'s…'):'自由发言，回车发送');
      if(left<=0&&_sayCDTick){clearInterval(_sayCDTick);_sayCDTick=null;}
    }
    function startSayCD(){
      _sayCDUntil=performance.now()+SAY_CD_MS;
      paintSayCD();
      if(_sayCDTick)clearInterval(_sayCDTick);
      _sayCDTick=setInterval(paintSayCD,100);
    }
    function sendPlayerSpeech(text){
      const m=G.meet;
      if(!m||m.phase!=='discuss'||G.spectMode)return false;
      /* 被拘留同样没有发言资格（与 say 状态总闸、AI 行为口径一致）。
         2026-11-19：过去这里漏判 detained —— 输入框亮着、话却在 say 总闸被静默吞掉。
         现在入口就挡住并给明确提示，不静默。 */
      if(!G.me.alive||G.me.downed||G.me.detained){toast('你现在不能发言');return false;}
      const raw=String(text||'').trim(); if(!raw)return false;
      /* 冷却期禁止发言（用户裁定），但**不能静默**：保留用户输入的文字，
         在发言框里留一条系统行说明"还要等几秒"。过去只 toast（画在画布底部、
         会议遮罩底下看不见），用户看到的是"我发了、字还在、却没反应"。
         过冷却后这句仍在输入框里，照常发出且一定在发言框看得到。 */
      const wait=_sayCDUntil-performance.now();
      if(wait>0){
        if(!_sayCDWarned){
          _sayCDWarned=true;
          say('系统','发言冷却中，还需 '+Math.ceil(wait/1000)+' 秒；这句话没发出，过冷却请重新点一次', 'sys');
        }
        toast('发言冷却 '+(wait/1000).toFixed(1)+'s，这次没发出');
        paintSayCD();
        return false;                 /* 禁止这次发言，但不吞输入、不静默 */
      }
      const el=document.getElementById('m-text'); if(el)el.value='';
      /* 'me' = 真人玩家发言专用通道：say 内三道 AI 节流闸一律豁免，
         只要上面资格判定放行，这句就一定进发言框（不再静默屏蔽）。 */
      say(G.me.name,raw,'me'); SND.vote(); playerTalk(raw);
      _sayCDWarned=false;
      startSayCD();
      return true;
    }
    function openMeeting(kind,reporter,victim){
      if(G.over)return;
      if(G.terminator&&kind!=='pre')return;
      /* 每夜会议上限（2026-11-02）：夜晚会议最多 MEET.perNight 场。
         白天/开局会议固定各 1 场，不受此限。 */
      const cap=SKSanity.MEET.perNight;
      if(kind==='night'&&(G.nightMeets||0)>=cap){
        if(G.simStats)G.simStats.nightMeetFull=(G.simStats.nightMeetFull||0)+1;
        if(reporter===G.me)toast('本夜会议已开满 '+cap+' 场，这次报告作废（报告额度不退）');
        return;
      }
      if(kind==='night')G.nightMeets=(G.nightMeets||0)+1;
      /* 会议**不打断任务流程**（2026-11-02）：清掉所有人的移动路径，但**保留 doing /
         _doing / _dur**。原因：tickDoing 的打断判据是「还在沿路径移动」，
         会后如果路径还在，玩家会被判成"移动打断了维修"，任务白做。 */
      for(const a of G.agents){
        a.path=null;a.moving=false;a._moveHit=false;
      }
      releaseAllDrags(true);
      closeBodyCard();
      closeCams(true);closePipePick(true);closeSabPick(true);
      /* 会议盖住小游戏：只收遮罩、不结算任务（会议不打断任务这条不动），
         会后玩家还在原地，tickDoing 会用剩余时长重新开一局。 */
      if(global.SKMiniGame&&SKMiniGame.isOpen())SKMiniGame.close();
      if(G.me)G.me._mg=false;
      closeWheel(true);
      const vp=victim?bodyPos(victim):null;
      const vx=vp?vp[0]:(victim?victim.x:0), vy=vp?vp[1]:(victim?victim.y:0);
      const r=victim?roomAt(vx,vy):null;
      const roomName=victim?(r?r.name:(inCorr(vx,vy)?'走廊':(vp||victim?'未知位置':'—'))):'—';
      /* 先按现场事实建上下文（尸体清场前算，保留死亡坐标），再清场 */
      const ctx=buildMeetCtx(kind,reporter,victim);
      logEvent('meeting',{kind:kind,reporter:reporter?reporter.i:null,
        victim:victim?victim.i:null,room:r?r.id:null,
        x:victim?+vx.toFixed(1):null,y:victim?+vy.toFixed(1):null});
      if(kind==='night'&&victim)
        logEvent('report',{actor:reporter?reporter.i:null,victim:victim.i,room:r?r.id:null,
          x:+vx.toFixed(1),y:+vy.toFixed(1)});
      // 尸体在会议开始时就清场（与经典规则一致）；濒死者还活着，继续躺着
      for(const a of G.agents) if(!a.alive&&!a.bodyGone) a.bodyGone=true;
      const discuss=kind==='day'?SKSanity.MEET.discussDay:
        kind==='pre'?SKSanity.MEET.discussPre:SKSanity.MEET.discussNight;
      const voteT=kind==='pre'?0:
        (kind==='day'?SKSanity.MEET.voteDay:SKSanity.MEET.voteNight);
      const remainMs=kind==='night'?(G.simMode?Math.max(0,G.simT||0)*1000:
        (G.phase?SKClock.remaining(G.phase,performance.now()):NIGHT*1000)):NIGHT*1000;
      if(G.simMode&&G.simStats)G.simStats.meetings++;
      G.meet={kind,reporter,victim,room:roomName,phase:'discuss',t:discuss,
              seq:(G.meetSeq=(G.meetSeq||0)+1),
              discuss,voteT,votes:{},tally:null,remainMs:remainMs,startAt:performance.now(),
              ctx,lines:[]};
      document.getElementById('meet').classList.remove('hide');
      /* DEV / 旁观横栏此刻可能刚显示：量一次高度，把会议卡整体让下去（T3） */
      if(!G.simMode)syncDevUi();
      document.getElementById('m-title').textContent=
        kind==='pre'?'第 1 天 · 开局公开讨论':(kind==='day'?('第 '+G.night+' 天 · 全员会议'):'紧急会议');
      document.getElementById('m-sub').textContent=
        kind==='pre'?('开局航行简报（'+discuss+' 秒）· 本轮不投票 · 点击「跳过讨论」立即进入第 1 夜')
        :(kind==='day'&&G._overtime
          ?('讨论 '+discuss+' 秒 + 投票 '+voteT+' 秒 · 上一场会议拖到了天亮')
          :('讨论 '+discuss+' 秒 + 投票 '+voteT+' 秒'+
            (kind==='day'?'':' · 会议期间夜晚暂停 · 任务进度保留')));
      document.getElementById('m-rows').style.display=victim?'':'none';
      document.getElementById('m-room').textContent=roomName;
      document.getElementById('m-by').textContent=reporter?tagName(reporter):'—';
      document.getElementById('m-vic').textContent=victim?tagName(victim):'—';
      const vl=document.getElementById('m-vic-l');
      if(vl)vl.textContent=victim?(victim.alive?'濒死者':'死者'):'伤者';
      document.getElementById('m-ph').textContent='讨论';
      const canAct=G.me.alive&&!G.me.downed&&!G.spectMode;
      const canSkip=canAct||G.spectMode;   /* 旁观者可以快进讨论，但不能发言/投票 */
      const skipBtn=document.getElementById('m-skip');
      skipBtn.classList.toggle('hide',!canSkip);
      skipBtn.textContent=G.spectMode?'跳过讨论（旁观）':'跳过讨论';
      const inp=document.getElementById('m-text');
      inp.disabled=!canAct;
      inp.placeholder=canAct?'自由发言，回车发送':(G.spectMode?'旁观者只读':'幽灵只能旁观');
      /* 与输入框同源：不能发言时发送按钮也一并禁用（含投票期结束回到讨论的重置） */
      const sndBtn=document.getElementById('m-send');
      if(sndBtn)sndBtn.disabled=!canAct;
      /* 新会议不继承上一场的冷却（2026-11-18）：否则第一句话会被上一场残留的
         2 秒挡住，玩家会以为"又发不出去"。 */
      _sayCDUntil=0; _sayCDWarned=false; paintSayCD();
      /* 讨论阶段就把投票按钮放出来（2026-11-05 用户裁定）：可以现在投，也可以边听边改 */
      renderVoteButtons();
      document.getElementById('m-tally').innerHTML='';
      document.getElementById('m-skip-vote').classList.add('hide');
      document.getElementById('m-say').innerHTML='';
      clearNewLines();
      /* 2026-11-08：同人同场台词去重的"本场已用"表，每场清空 */
      for(const a of G.agents)a._lineUsedMeet=null;
      syncMeetTemplates();
      if(!canAct) say(G.spectMode?'旁观者':G.me.name,G.spectMode?'（旁观）只读观战，不参与讨论与投票。':'（幽灵）我在看着。','sys');
      /* 手里有确证 / 准-确证的人，会议一开始就把票压上（2026-11-05）。
         这是"可改票"的另一半：先投，才有"听完改票"这回事。 */
      castEarlyVotes(G.meet);
      startChatter(G.meet);
      if(!G.simMode)meetingTimer();
    }
    function meetingTimer(){
      clearInterval(meetingTick);
      meetingTick=setInterval(()=>{
        const m=G.meet; if(!m){clearInterval(meetingTick);return;}
        /* 真暂停（幽灵/旁观者在会议里按 ESC）期间会议时钟冻结，否则"已暂停"是假的；
           只认 G.pauseMeet —— 夹具用 `g.paused=true` 当"冻结世界但要推进台词"的开关。 */
        if(G.pauseMeet)return;
        m.t-=0.1;
        if(m.phase==='discuss'&&m.t<=0){ if(m.voteT>0) startVote(); else finishMeeting(); }
        else if(m.phase==='vote'&&m.t<=0) closeVote();
        else if(m.phase==='reveal'&&m.t<=0) finishMeeting();
        const ph=document.getElementById('m-ph');
        if(ph&&G.meet) ph.textContent=
          (m.phase==='discuss'?'讨论 ':m.phase==='vote'?'投票 ':'公布 ')+Math.max(0,m.t).toFixed(0)+'s';
      },100);
    }
    /* 场上「最多人指控 / 最大嫌疑」的目标（不含 a 自己）：投票里的从众锚点。
       情绪层用它实现「激进的人被带着走」，谨慎的人仍可弃权。 */
    function leadingAccused(self){
      const tally={};
      for(const w of G.agents){
        if(!w.alive||w===self)continue;
        for(const k of [w.accuse,w.suspect]){
          if(k==null||k===self.i)continue;
          const t=G.agents[k];
          if(!t||!t.alive)continue;
          tally[k]=(tally[k]||0)+1;
        }
      }
      let best=null,bn=0;
      for(const k in tally){if(tally[k]>bn){bn=tally[k];best=+k;}}
      return bn>=2?best:null;
    }
    /* ---------------- 会议中改票（2026-11-05 用户裁定）----------------
       用户口径：**AI 可以在会议进行中改票，依据是别人当场说的话**。
       四条约束，少一条这条机制就退化成"随机抖动"：
         ① `known`（亲眼确证）**不松绑**：见过的人不会因为别人一句话改票，
            也不会被弃票盾挡掉 —— 用户 2026-11-05 明确保留这一条；
         ② 改票必须由**可指认的发言**触发：谁说的、把票从谁改到谁，全部记进
            `m.voteStory`，门禁可以结构化断言"没有发言就没有改票"；
         ③ 只能在自己的信念排序里改（`sus[新目标] > sus[旧目标] + 0.08`）——
            听得进话，但不是听谁的话就投谁；
         ④ 先投的是「手里有硬东西」的人；没想好的人可以一直听到投票开始。
       同批裁定：「通胀降判断」不做（`TESTIFY` 权重不动）。 */
    /* 假设层（2026-11-06）：两个假说难分高下且手里没有硬证据 → 不投。
       判断依据是 sus **分布结构**，不是随机抖动；确证/准-确证/已公开指控都优先于它。 */
    function hypothesisCompeting(a){
      return !a.alien && hypothesisSpread(a).competing;
    }
    /* 统一身份轴（h = P(目标是人类)，一张表两个导出）2026-11-18 已归位：
       数值真源 js/ai/sanity.js#IDENTITY，函数真源 js/t2/ai.js#identityAxis / hostileProb。
       搬家的原因写在 js/ai/sanity.js 的 ④′ 段：数值表留在本文件闭包里违反红线 14，
       而 js/t2/ai.js 的 topSus 现在要读它（R12.8 人类侧改读统一轴），反向依赖拿不到函数。
       本文件只保留下面这几个把 h 换算成行为系数的函数（targetDistMul / hostileWeight）。 */
    function targetDistMul(h){
      return IDENTITY.targetMulMax-(IDENTITY.targetMulMax-IDENTITY.targetMulMin)*h;
    }
    /* H 作为候选权重：不给每帧掷骰，只在候选池里按敌对概率加权。
       异形侧用 0.08 + h²（更尖，但保留探索）；人类侧维持线性，
       因为人类的 known/almost 分支已经先行，软层只做兜底。 */
    function hostileWeight(a,t){
      const p=hostileProb(a,t);
      return a.alien ? (IDENTITY.alienExplore+Math.pow(p,IDENTITY.alienPow))
        : Math.max(0.01,p);
    }
    function weightedHostileTarget(a,cands){
      let total=0,pick=null;
      for(const t of cands){
        if(!t||!t.alive||t.downed||t===a)continue;
        if(a.alien&&isMate(a,t.i))continue;
        const w=hostileWeight(a,t);
        total+=w;
        if(Math.random()*total<w)pick=t;
      }
      return pick;
    }
    /* 公开指控热度：**只数当众指认**（谁 accuse 了谁），不读任何人的私有 sus / known。
       `self` 与目标本身不计；死人与濒死者不算声音。 */
    function publicAccuseHeat(t,self){
      if(!t)return 0;
      let n=0;
      for(const x of G.agents){
        if(x===self||x===t||!x.alive||x.downed)continue;
        if(x.accuse===t.i)n++;
      }
      return n;
    }
    /* 异形的社交顺势（2026-11-06 · AI 拟人化）
       ------------------------------------------------------------
       真人冒充者的基本功不是"猜谁最像人类"，而是**看场上谁已经被咬**：
       顺着已有的公开嫌疑踩一脚，既省力又不容易被当成孤票；
       反过来，在全场都信某个人时突然咬他，等于自己举手说"我是外人"。
       两条分支：
         ① 有靶子（热度 ≥ SOCIAL.hotMin）→ 按性格概率 `SKTrait.C.pileOn` 顺势，
            只在**热度最高的一档**里挑，平手随机；
         ② 没靶子 / 没顺势 → 维持原来的身份轴加权（先验相同时近似均匀）。
       返回 `{i, why, heat}`：`why` 供门禁做结构化断言，台词与玩家侧不读它。 */
    /* 异形先发制人（2026-11-08 用户裁定）
       「异形会率先进行指控。比如它甚至有可能在人类之前就说某个人是异形。
         而不是反击指控。他指控某个人是异形的时候，甚至有可能是第一句话说出来的。」
       与 planAlienDeception 的分工：那条走「被确证后反咬 / 被动搅浑水」；
       这条只管**抢在人类之前定调**，不依赖"谁先咬过谁"。
       与 COFRAME 的分工：COFRAME 管「几个人一起咬」，这条管「谁先开口」。
       红线：靶子只从 `humanT` / 距离 / 非队友里挑（weightedHostileTarget），
             不读阵营表；假口供只写传闻（heard_frame_opening），绝不写 known。 */
    function planFirstAccuse(m){
      const out={by:null,target:null,kind:null,room:null,allies:[]};
      if(!m||m.kind==='pre')return out;          /* 开局讨论还没死人，不抢先咬 */
      if(Math.random()>=SKSanity.FIRST.chance)return out;
      const pool=G.agents.filter(x=>x.alive&&!x.downed&&(x!==G.me||G.spectMode));
      const aliens=pool.filter(x=>x.alien);
      if(!aliens.length)return out;
      /* 先开口的人随机选一只异形：不按"谁更干净"排序 —— 那需要读私有 sus，
         等于用上帝视角挑发言人。真人局里是"谁憋不住谁先说"。 */
      const liar=aliens[Math.floor(Math.random()*aliens.length)];
      const targets=pool.filter(x=>x!==liar&&!x.alien&&!isMate(liar,x.i));
      if(!targets.length)return out;
      const tgt=weightedHostileTarget(liar,targets);
      if(!tgt)return out;
      out.by=liar; out.target=tgt.i;
      /* 2026-11-21 用户裁定：先发制人也可以说软话（语气像"我就是觉得不对"），
         硬话只按 hardLine 概率 —— 否则异形的硬话比例永远高于人类，可被反推。 */
      out.kind=Math.random()<(SKSanity.MISLEAD.hardLine||0.15)
        ?(Math.random()<0.7?'saw_red':'saw_pipe')
        :['sus_high','quick_report','heard_frame','near_body'][Math.floor(Math.random()*4)];
      out.room=alibiOf(tgt).room||null;
      /* 附议者：复用 COFRAME 的声势口径（最多 maxAccusers-1 个，优先已认出的队友） */
      const others=aliens.filter(x=>x!==liar);
      others.sort((p,q)=>(isMate(q,liar.i)?1:0)-(isMate(p,liar.i)?1:0));
      for(const x of others){
        if(out.allies.length>=Math.max(0,SKSanity.FIRST.maxAccusers-1))break;
        out.allies.push(x);
      }
      return out;
    }
    function alienSocialPick(a,pool,heatMap){
      if(!pool||!pool.length)return {i:null,why:'none',heat:0};
      const heat=t=>heatMap?((heatMap[t.i]||0)):publicAccuseHeat(t,a);
      let top=-1,hot=[];
      for(const t of pool){
        const h=heat(t);
        if(h<SKSanity.SOCIAL.hotMin)continue;
        if(h>top){top=h;hot=[t];}
        else if(h===top)hot.push(t);
      }
      /* 概率为 0 时**不要**调用 Math.random()：关掉机制的那一档不该挪动随机流，
         否则 A/B 的对照组和正式口径会从第一个会议起就走上两条随机路径。 */
      const pileP=SKTrait.C.pileOn(a);
      if(pileP>0&&hot.length&&Math.random()<pileP){
        const t=hot[Math.floor(Math.random()*hot.length)];
        return {i:t.i,why:'pile',heat:top};
      }
      const pick=weightedHostileTarget(a,pool);
      return {i:pick?pick.i:null,why:'h',
        heat:pick?heat(pick):0};
    }
    /* 顺势构陷的靶子选择（只读公开指控）：场上有靶子时按 `SOCIAL.frameFollow` 往上泼，
       没有就返回 null，由调用方退回随机挑一个。单独抽出来是为了门禁能结构化断言，
       不用去猜一段台词里到底在咬谁。 */
    function alienFrameTarget(liar,targets){
      if(!liar||!targets||!targets.length)return {t:null,why:'none'};
      let top=-1,hot=[];
      for(const t of targets){
        const h=publicAccuseHeat(t,liar);
        if(h<SKSanity.SOCIAL.hotMin)continue;
        if(h>top){top=h;hot=[t];}
        else if(h===top)hot.push(t);
      }
      if(hot.length&&SKSanity.SOCIAL.frameFollow>0&&Math.random()<SKSanity.SOCIAL.frameFollow)
        return {t:hot[Math.floor(Math.random()*hot.length)],why:'follow',heat:top};
      return {t:null,why:'random'};
    }
    /* 伙同投票（2026-11-06 用户裁定）：异形队友 A 公开指控 T 后，
       认出 A 且信任 A 的异形 B 会跟票 T。只用 a.mates（亲眼目击推断），
       不读系统队友表；A 的洗白指控（_busTarget）不带队。
       跟票概率：B 被 A 当众保过（trust≥0.25）→ 必跟；只认出队友 → 由性格 followChance 决定。
       目标若是 B 自己认出的队友 / 恩人，则跳过（不能为了跟票把自家队友送走）。 */
    function alienPackLead(){
      for(const x of G.agents){
        if(!x.alien||!x.alive||x.downed||x.accuse==null)continue;
        const t=G.agents[x.accuse];
        if(!t||!t.alive||t.downed||t===x||isMate(x,t.i))continue;
        if(x._busTarget!=null)continue;
        return x;
      }
      return null;
    }
    function mateFollowChance(a,lead){
      const tr=Math.max(0,emotionOf(a,lead.i));
      if(tr>=0.25)return 1;
      return Math.min(0.9,0.45+0.35*SKTrait.C.followChance(a));
    }
    function voteLean(a){
      const kn=bestKnownTarget(a);
      /* 2026-11-21：known 也可能因"目击队友作案"落到队友身上（旧 bug），
         这里再兜一道 —— 异形绝不因 known 投队友。 */
      if(kn&&!isMate(a,kn.i))return {v:kn.i,s:3,why:'known'};
      const af=bestAlmostTarget(a);
      if(af&&!isPatron(a,af.i)&&!almostFriendOf(a,af.i)&&(!a.alien||!isMate(a,af.i)))
        return {v:af.i,s:2.5,why:'almost'};
      const sp=a.suspect;
      /* 2026-11-21 用户质询「异形不会投队友吧」：补上 isMate ——
         suspect 可能因目击认错（misId）落到队友身上，绝不能凭它送走自己人。 */
      if(sp!=null&&G.agents[sp]&&G.agents[sp].alive&&!G.agents[sp].downed&&sp!==a.i&&
        !isMate(a,sp)&&
        !(a.mind&&a.mind.knownHuman&&a.mind.knownHuman[sp]))
        return {v:sp,s:2,why:'suspect'};
      if(hypothesisCompeting(a))return {v:-1,s:0,why:'competing'};
      const bs=bestSusTarget(a,0.55);
      if(bs&&!isPatron(a,bs.i)&&!almostFriendOf(a,bs.i)&&!isMate(a,bs.i))
        return {v:bs.i,s:1,why:'sus'};
      return {v:-1,s:0,why:'none'};
    }
    function castEarlyVotes(m){
      if(!m||m.voteT<=0)return 0;
      m.voteMeta=m.voteMeta||{};
      let n=0;
      for(const a of G.agents){
        if(!a.alive||a.downed||(!G.spectMode&&a===G.me))continue;
        const lean=voteLean(a);
        if(lean.s<2)continue;              /* 只有手里有硬东西的人先投 */
        m.votes[a.i]=lean.v;
        m.voteMeta[a.i]={v:lean.v,s:lean.s,why:lean.why,chg:0,early:1,
          rev:(a.mind&&a.mind.rev)|0,t:Math.round(m.t)};
        n++;
      }
      if(G.simStats)G.simStats.earlyVotes=(G.simStats.earlyVotes||0)+n;
      m.earlyVotes=n;
      return n;
    }
    /* ---- 描述准确率（2026-11-07 用户裁定）----
       「压低人类 AI 的描述准确率（像真人那么记错看错。）」
       真人转述一句话，舱室、动作、把握程度都可能走样；这里让**说出口的证言**
       在进入听众记忆之前按 SKSanity.DESC 做一次可解释偏差：
         · 房间换成同船另一间真实舱室（不凭空造词）
         · 动作换成同类动作（出刀 / 钻管道 / 红光互串）
         · 只要记错一处，置信度与嫌疑权重一起打折
       只作用于传闻 / 言语类证据；亲眼目击（src:'sight'）不动 —— 认错人由 MISID 负责。
       偏差写进 ev 的副本，不污染原证言对象（同一条可能被多个听众引用）。 */
    function descDistort(it){
      const D=SKSanity.DESC;
      if(!D||!D.on||!it.ev||it.ev.src==='sight'||it.ev.kind==='heard_vouch')
        return {ev:it.ev,wgt:it.wgt};
      let ev=it.ev,wgt=it.wgt,touched=false;
      const clone=()=>{if(!touched){ev=Object.assign({},it.ev);touched=true;}};
      if(it.ev.room!=null&&Math.random()<D.roomErr){
        const isId=typeof it.ev.room==='string'&&M.rooms.some(r=>r.id===it.ev.room);
        const pool=M.rooms.filter(r=>isId?r.id!==it.ev.room:r.name!==it.ev.room);
        if(pool.length){
          clone();
          const r=pool[Math.floor(Math.random()*pool.length)];
          ev.room=isId?r.id:r.name;
        }
      }
      const SWAP={saw_knife:'saw_pipe',saw_pipe:'saw_red',saw_red:'saw_knife',
        saw_sabotage:'saw_knife',heard_accuse:'heard_frame',heard_frame:'heard_accuse'};
      if(it.ev.kind&&Math.random()<D.kindErr&&SWAP[it.ev.kind]){
        clone(); ev.kind=SWAP[it.ev.kind];
      }
      if(touched){
        ev.conf=+(Math.max(0.1,(it.ev.conf||0.5)*D.confLoss)).toFixed(2);
        wgt=+(it.wgt*D.confLoss).toFixed(4);
        ev.descErr=1;
        if(G.simStats)G.simStats.descErrors=(G.simStats.descErrors||0)+1;
      }
      return {ev,wgt};
    }
    /* 一条"听来的证词"进听众的**整局滑窗**（R11.7）：满 10 条顶掉最旧的。
       只数听来的（src==='speech'）：亲眼目击另有归宿（mind.mem / why），
       正向背书（heard_vouch）不占额度。
       ⚠ 2026-11-18：这段从 deliverTestimony 里提出来成唯一实现点，
       因为**玩家当众说的证词也要进这条窗口** —— 它同时是"这人最近带了几次节奏"的
       唯一可观察依据（settleAccountability 的 spamMul 读它）。
       原来玩家那条链直接写听众的 mem、绕过这个窗口，所以既没有额度、也没有频率记账。
       返回被顶掉的条数（调用方汇总成 G.heardOverflowN）。 */
    function pushHeard(w,it,wgt){
      if(!w||!w.mind||!it||!it.ev||it.ev.src!=='speech'||it.ev.kind==='heard_vouch')return 0;
      const heard=w.mind.heard||(w.mind.heard=[]);
      let drop=0;
      while(heard.length>=SKSanity.ATTN.heardMax){
        heard.shift();drop++;
        G.heardDroppedN=(G.heardDroppedN||0)+1;
      }
      heard.push({by:it.by,tgt:it.tgt,w:wgt,kind:it.ev.kind,
        night:G.night,t:evNow(),
        seq:(G.heardSeq=(G.heardSeq||0)+1)});
      return drop;
    }
    /* 把排队中的证言发给听众：byId=null 表示「剩下的全发」。
       谁开口就发谁的 —— 这样"听到"这件事才有时间点，改票才有由头。 */
    function deliverTestimony(m,byId){
      if(!m||!m.ctx)return 0;
      const q=m.ctx.testimony; if(!q||!q.length)return 0;
      let n=0,drop=0;
      for(const it of q){
        if(it.said)continue;
        if(byId!=null&&it.by!==byId)continue;
        it.said=1;
        const w=G.agents[it.li];
        if(!w||!w.alive||w.downed||!w.mind)continue;
        const d=descDistort(it);
        /* 注意力窗口（2026-11-08 用户裁定，同日修订）
           原口径：「只会收取 10 条信息，优先早期」→ 满了丢弃新证词。
           修订口径（用户 2026-11-08）：「整局十条改成新的证词替换旧的」
           ⇒ 滑动窗口：满 10 条时**顶掉最旧的一条**，新证词照常进来。
           实现提进了 pushHeard（2026-11-18），玩家当众证词也走同一条。
           ⚠ 被顶掉的旧证词**不回收 sus**：用户要的是"新证词替换旧的"，
           不是"听了又忘"。回收会让替换口径与丢弃口径几乎等价
           （实测 48.2% vs 48.9%），等于证言通道照样关闭 —— 那不是这条指令的意思。 */
        drop+=pushHeard(w,it,d.wgt);
        susAdd(w,it.tgt,d.wgt,it.reason,d.ev);
        if(it.reason==='heard_accuse'&&G.meet){
          /* 公开指控（2026-11-21 用户裁定）：全场每个开会者都能看到 ——
             ① 煽动：每一名公开指控者 → 全场对目标 E+incitePer，累计封顶 inciteCap；
             ② 被指控者对指控者记仇 E（accused）；
             ③ 空口指控（无 accuseWhy 依据）→ 指控者 T −20（全场可见）。 */
          const EM=SKSanity.EMOTE, AX2=SKSanity.AXIS;
          const tgt=G.agents[it.tgt], spk=G.agents[it.by];
          const inc=(G.meet.ctx.incite||(G.meet.ctx.incite={}));
          const had=inc[it.tgt]||0;
          const add=EM.incitePer;
          const nv=Math.max(EM.inciteCap,Math.min(0,had+add));
          if(nv!==had){
            inc[it.tgt]=nv;
            for(const w2 of G.agents){
              if(!w2||!w2.alive||w2.downed||w2===tgt||!w2.mind||w2.i===it.by)continue;
              emoAdd(w2,it.tgt,nv-had,'incite');
            }
          }
          if(tgt&&tgt.alive&&!tgt.downed&&spk)emoAdd(tgt,it.by,EM.accused,'accused_me');
          if(spk&&!(spk.accuseWhy&&spk.accuseWhy.solid)){
            /* 2026-11-21 修：空口指控**每人每场会议对同一指控者只记一次**。
               旧写法每条指控都给全场每个听众扣 20 —— 一场会议 11 人互相指控，
               总账 −6888 分，全场 T 崩盘（实测人类 100%）。
               「扣指控者 20 分」是全场共识的一次性判断，不是逐条复利。 */
            const ea=(G.meet.ctx.emptyAcc||(G.meet.ctx.emptyAcc={}));
            for(const w2 of G.agents){
              if(!w2||!w2.alive||w2.downed||w2===spk||!w2.mind)continue;
              const ek=it.by+'|'+w2.i;
              if(ea[ek])continue;
              ea[ek]=1;
              credAdd(w2,it.by,AX2.emptyAccuse!=null?AX2.emptyAccuse:-20,'empty_accuse');
            }
          }
        }
        n++;
      }
      if(drop)G.heardOverflowN=(G.heardOverflowN||0)+1;
      if(n)reconsiderVotes(m,byId);
      return n;
    }
    /* 公共声势：**已经说出口**的指控（含说的人可不可信），不是别人的内心。
       真人改票很少因为"我的嫌疑分动了 0.02"，而是"三个人都这么说，那我也投他"。
       所以改票判据 = 自己的 sus + 这场会议里针对他的公开指控分量（封顶 0.30）。 */
    function votePressure(a,tgt){
      const q=(G.meet&&G.meet.ctx&&G.meet.ctx.testimony)||[];
      let p=0;
      for(const it of q){
        if(!it.said||it.reason!=='heard_accuse'||it.tgt!==tgt)continue;
        p+=0.10*Math.max(0.5,Math.min(1,credOf(a,it.by)));
      }
      /* 2026-11-05 G3：同一目标既被指控又被背书 → 证言之间有冲突，
         公开声势不该照样滚雪球。只压声势，不动自己的 sus。 */
      const rel=statementRelation(q,(G.meet&&G.meet.ctx&&G.meet.ctx.vouches)||[],tgt);
      if(rel.damp<1&&G.simStats)G.simStats.statementDamp=(G.simStats.statementDamp||0)+1;
      return Math.min(0.30,p*rel.damp);
    }
    /* 改票时的目标选择：自己的 sus + 已经说出口的公开指控分量。
       与 voteLean 的分工：voteLean 决定"会前先投谁"（只有信念，没有声势），
       这里决定"听完之后谁更该投"（允许被公开声势推过去）。 */
    function bestVoteTarget(a){
      let best=null,bs=-1;
      for(const t of G.agents){
        if(!t.alive||t.downed||t===a)continue;
        /* 2026-11-21：异形的最终投票**绝不投队友** —— 队友的 trustRaw 是 +999
           （嫌疑 0），全场无信息时 s=0 反而可能被第一个选中，必须显式排除。 */
        if(isMate(a,t.i))continue;
        if(!a.alien&&a.mind&&a.mind.knownHuman&&a.mind.knownHuman[t.i])continue;
        if(isPatron(a,t.i))continue;
        /* 2026-11-21 平衡修：准-确证人类（T≥200）不再**跳过**投票，
           改为打分折半（见下方 s 计算）——「基本是好人」是辩护倾向，不是免疫。
           旧写法直接 continue，T 封顶 200 后满场互保、异形必输（100 局人类 99%）。 */
        let s=beliefOf(a,t.i)+votePressure(a,t.i);
        if(almostFriendOf(a,t.i))s*=0.5;   /* 准-确证人类：票压减半，不免疫 */
        if(s>bs){bs=s;best=t;}
      }
      return best?{v:best.i,s:bs,why:'score'}:{v:-1,s:0,why:'none'};
    }
    function reconsiderVotes(m,byId){
      if(!m||m.phase!=='discuss'||!m.voteMeta)return 0;
      const sp=byId==null?null:G.agents[byId];
      let changed=0;
      for(const a of G.agents){
        if(!a.alive||a.downed||(!G.spectMode&&a===G.me))continue;
        const mm=m.voteMeta[a.i];
        if(!mm||mm.why==='known')continue;      /* 确信不松绑 */
        const lean=bestVoteTarget(a);
        if(lean.v<0||lean.v===mm.v)continue;
        const now=lean.s;
        const old=(mm.v>=0?beliefOf(a,mm.v)+votePressure(a,mm.v):0);
        if(!(now>old+0.10))continue;            /* 公开声势盖不过原来的判断，不跟风 */
        const cred=sp?credOf(a,sp.i):0.5;
        if(Math.random()>0.35+0.34*Math.max(0,Math.min(1,cred)))continue;
        m.votes[a.i]=lean.v;
        m.voteMeta[a.i]={v:lean.v,s:lean.s,why:lean.why,chg:(mm.chg||0)+1,
          early:mm.early,rev:(a.mind&&a.mind.rev)|0,t:Math.round(m.t)};
        (m.voteStory=m.voteStory||[]).push({who:a.i,from:mm.v,to:lean.v,by:byId,t:Math.round(m.t)});
        changed++;
        if(G.simStats)G.simStats.voteChanges=(G.simStats.voteChanges||0)+1;
        logEvent('vote_change',{actor:a.i,from:mm.v,to:lean.v,by:byId});
      }
      return changed;
    }
    /* 投票区（2026-11-05 用户裁定）：**讨论阶段就可以投，投票结束前都可以改**。
       以前只有 vote 阶段才生成按钮，玩家必须等讨论走完；现在两处共用同一个渲染器，
       点谁就覆盖谁，改票次数记进 `stats.voteChanges`（只统计玩家自己的改票）。
       注意：`m.votes` 从会议开始就存在，closeVote 才结算 —— 因此早投不会提前锁定。 */
    function renderVoteButtons(){
      const box=document.getElementById('m-who'); if(!box)return;
      const m=G.meet;
      box.innerHTML='';
      const canAct=!!(m&&G.me.alive&&!G.me.downed&&!G.spectMode);
      box.classList.toggle('hide',!canAct);
      if(!canAct)return;
      const cur=m.votes?m.votes[G.me.i]:null;
      const paint=(btn,v)=>{ if(cur===v)btn.style.borderColor='#F0C674'; };
      /* 重置未选按钮的边框：同族队友保留暗红边框（与地图 ◆同族 名牌同色），
         其他人回默认灰；选中态仍由 paint / onclick 覆盖成金色。 */
      const borderOf=c=>c.classList.contains('vote-mate')?'#7A2A2A':'#313B4B';
      for(const a of G.agents){
        if(!a.alive||a===G.me)continue;
        const btn=document.createElement('button');
        /* 终结者时刻：会议面板里亮身份（R2.9 的公开事件，与漂浮名牌、AI 判定
           共用同一个 G.revealAll）。只公开"异形 / 人类"这一层，不公开凶手归属。 */
        btn.textContent=tagName(a)+(G.revealAll?(a.alien?' · 内鬼':' · 人类'):'');
        /* 2026-11-22 用户裁定：结伴局（或局中已认出队友的）异形玩家在投票名单里
           也能看到队友标注 —— 与地图头顶 ◆同族 共用 isMyMate 判据（红线 15）。
           标注做成独立 <span>，按钮 textContent 前缀仍为「编号 + 名字」，
           既有「按完整 tag 找按钮」的门禁断言不受影响。 */
        if(isMyMate(a)){
          btn.classList.add('vote-mate');
          const badge=document.createElement('span');
          badge.className='mate-badge';
          badge.textContent='◆同族';
          btn.appendChild(badge);
        }
        paint(btn,a.i);
        btn.onclick=()=>{
          const prev=m.votes[G.me.i];
          if(prev!=null&&prev!==a.i&&G.stats)G.stats.voteChanges=(G.stats.voteChanges||0)+1;
          m.votes[G.me.i]=a.i;
          [...box.children].forEach(c=>{c.style.borderColor=borderOf(c);});
          btn.style.borderColor='#F0C674';
        };
        box.appendChild(btn);
      }
      const sk=document.createElement('button');
      sk.textContent='弃权';
      paint(sk,-1);
      sk.onclick=()=>{
        const prev=m.votes[G.me.i];
        if(prev!=null&&prev!==-1&&G.stats)G.stats.voteChanges=(G.stats.voteChanges||0)+1;
        m.votes[G.me.i]=-1;
        [...box.children].forEach(c=>{c.style.borderColor=borderOf(c);});
        sk.style.borderColor='#F0C674';
      };
      box.appendChild(sk);
    }
    function startVote(){
      const m=G.meet;
      /* 讨论里没被说出口的证言在这里补发：总集合与旧版逐条一致，
         变的只是时间点（旧版一开会就全部生效）。补发之后还能改最后一次票。 */
      deliverTestimony(m,null);
      m.phase='vote'; m.t=m.voteT;
      stopChatter();
      /* 2026-11-20 态度互斥自检：讨论全部说完、投票开始之前跑一次（应为 0 违例） */
      auditStance(m);
      document.getElementById('m-skip').classList.add('hide');
      const tpl=document.getElementById('m-tpl'); if(tpl)tpl.classList.add('hide');
      /* T5（2026-11-05）：投票期发言通道已经关闭（sendPlayerSpeech 在 phase!=='discuss'
         时直接 return），但输入框仍能打字、发送按钮仍可点，玩家会以为发出去了。
         这里显式禁用并改占位，讨论期由 openMeeting 恢复。 */
      const vinp=document.getElementById('m-text'), vsb=document.getElementById('m-send');
      if(vinp){vinp.disabled=true;vinp.placeholder='投票中…';}
      if(vsb)vsb.disabled=true;
      /* 讨论期已经投过的票保留高亮，这里只重绘；投票到 closeVote 才结算 */
      renderVoteButtons();
      /* 投票等待结束后，给玩家一个“跳过投票”出口：
         只结束剩余投票时间；已经投给谁就保留那一票，没投才记弃权。
         与“跳过讨论”同语义，不改变任何 AI 票。 */
      document.getElementById('m-skip-vote').classList.toggle('hide',
        !(G.me.alive&&!G.me.downed&&!G.spectMode));
      // AI 投票：先说出口的指控 → 证据链最高嫌疑 → 人类无证据弃权；异形随机独立投票
      const packLead=alienPackLead();
      voteBallotsForAll(m,packLead);
      /* 态度互斥优先于其它兜底：先把"当众保过又投他"的票清掉，再走信誉/准-确证那些概率闸 */
      voteStanceFallback(m);
      voteTrustFallback(m);
      voteQuasiConfirm(m);
      voteFillStubs(m);
    }
    /* 投票主体：票权 / 门槛 / 改票 / 终结者 / 异形同伙回避（startVote 拆分第三批） */
    function voteBallotsForAll(m,packLead){
      for(const a of G.agents){
        if(!a.alive||(!G.spectMode&&a===G.me)||a.downed)continue;
        /* 先投的人：这段时间没听到能改我判断的话，就不重掷一次骰子。
           `rev` 只在 susAdd 时自增 —— 有发言改变了我的信念才允许重算，
           否则"改票"就成了随机数换了个理由。 */
        const mm=m.voteMeta&&m.voteMeta[a.i];
        if(mm&&mm.early&&((a.mind&&a.mind.rev)|0)===mm.rev){
          if(G.simStats)G.simStats.earlyKept=(G.simStats.earlyKept||0)+1;
          continue;
        }
        /* 确证优先：见过异形专属行为的人不需要再猜，直接投确证目标 */
        if(!a.alien){
          const kn=bestKnownTarget(a);
          if(kn&&!isMate(a,kn.i)){ m.votes[a.i]=kn.i; continue; }
        }
        /* 情绪先于从众（2026-10-31）：被某人当众咬狠了（grudge≥0.6），
           激进的人大概率把票砸回去；被某人当众保过（trust≥0.8）就不过他的票。 */
        let emo=null,es=0;
        for(const t of G.agents){
          if(!t||!t.alive||t===a||isMate(a,t.i))continue;
          const g=Math.max(0,-emotionOf(a,t.i));
          if(g>es){es=g;emo=t;}
        }
        if(emo&&es>=0.6&&Math.random()<SKTrait.C.voteGrudgePull(a)/10){
          m.votes[a.i]=emo.i;continue;
        }
        /* 伙同投票：跟信任的异形队友走。认出的队友是基础；被当众保过则必跟。
           目标是自己认出的队友 / 恩人时不跟，避免把自家队友送走。 */
        if(a.alien&&packLead&&packLead!==a&&isMate(a,packLead.i)&&
           packLead.alive&&!packLead.downed&&packLead.accuse!=null){
          const pt=G.agents[packLead.accuse];
          if(pt&&pt.alive&&!pt.downed&&pt!==a&&!isMate(a,pt.i)&&!isPatron(a,pt.i)&&
             Math.random()<mateFollowChance(a,packLead)){
            m.votes[a.i]=pt.i;
            if(G.simStats)G.simStats.mateFollowVotes=(G.simStats.mateFollowVotes||0)+1;
            m.voteMeta=m.voteMeta||{};
            m.voteMeta[a.i]={v:pt.i,s:3,why:'mate_follow',chg:1,early:0,
              lead:packLead.i,t:Math.round(m.t)};
            continue;
          }
        }
        const patron=i=>isPatron(a,i);
        /* 2026-11-21 用户裁定「异形绝不投队友」：连"大义灭亲"洗白戏的
           _busTarget 例外也一并去掉 —— 话术可以公开指控认出的队友（planMateBus
           仍然说），但票绝不跟到队友头上。旧写法 `||a._busTarget===a.accuse`
           让 liar.accuse=队友 时穿过 isMate 闸，实测 probe-votemate 里
           vote=队友 / audit=1。去掉后 acc=null，异形回落到 9174 的正常投票
           （pool 已排除 isMate），嘴上的洗白戏保留、票不投自己人。 */
        const acc=(a.accuse!=null&&G.agents[a.accuse]&&G.agents[a.accuse].alive&&a.accuse!==a.i&&
          !patron(a.accuse)&&(!a.alien||!isMate(a,a.accuse)))?a.accuse:null;
        if(acc!=null){ m.votes[a.i]=acc; continue; }
        /* ---- 准-确证升级为**票权**（2026-11-02）----
           手上有一条活着的 almost.foe 就优先投他，与「已经公开指控过」同级。
           上一版只乘 ×1.6 权重，实测 almost.foe 每局 1.6 次却只贡献 1.84 张票
           （全场 1.4%），等于台词装饰。仍然**不是锁死**：证据一淡就降级、被 alibi
           清掉就消失，而且恩人（trust≥0.8）与 almost.friend 对象不过票。 */
        if(!a.alien&&SKSanity.ALMOST.foeVoteTier){
          const af=bestAlmostTarget(a);
          if(af&&!patron(af.i)&&!almostFriendOf(a,af.i)){
            m.votes[a.i]=af.i;continue;
          }
        }
        if(a.suspect!=null&&G.agents[a.suspect]&&G.agents[a.suspect].alive&&
          G.agents[a.suspect]!==a&&!patron(a.suspect)&&(!a.alien||!isMate(a,a.suspect))){
          if(!isMate(a,a.suspect)){ m.votes[a.i]=a.suspect; continue; }
        }
        /* 2026-11-06 假设层：走到这里说明没有确证 / 公开指控 / 准-确证 / 明确 suspect。
           若两个假说权重几乎一样，真人会弃权而不是闭眼挑一个。 */
        if(hypothesisCompeting(a)){
          m.votes[a.i]=-1;
          if(G.simStats){
            G.simStats.hypothesisAbstain=(G.simStats.hypothesisAbstain||0)+1;
            G.simStats.abstains=(G.simStats.abstains||0)+1;
          }
          continue;
        }
        const bs=bestSusTarget(a,0.5);
        if(bs&&(!a.alien||!isMate(a,bs.i))&&!patron(bs.i)){m.votes[a.i]=bs.i;continue;}
        if(a.alien){
          /* 诬陷要"带节奏"：已经公开指控过谁，就把票投给他 ——
             说了却不投，等于自己打自己的脸（真人玩家一眼就能看出破绽）。
             没有指控目标才退回随机，避免异形的票成为唯一异类。 */
          if(a.accuse!=null&&G.agents[a.accuse]&&G.agents[a.accuse].alive&&
             !G.agents[a.accuse].downed&&!isMate(a,a.accuse)){
            m.votes[a.i]=a.accuse;continue;
          }
          const all=G.agents.filter(x=>x.alive&&x!==a&&!isMate(a,x.i));
          const clean=all.filter(x=>!x.detained);
          const pool=clean.length?clean:all;
          /* 统一轴软层：没有指控/嫌疑时，按“目标像人类”的敌对概率加权，
             不再均匀随机。先验相同则权重相同，证据越多越偏向人类。 */
          const pick=weightedHostileTarget(a,pool);
          m.votes[a.i]=pick?pick.i:-1;
          continue;
        }
        /* 人类没有证据：弃权还是硬投，由性格决定（2026-10-31）。
           激进的人不肯空手弃权——跟着场上最多的指控投，或者投嫌疑最高的那个；
           谨慎的人几乎必弃权。 */
        if(Math.random()<SKTrait.C.voteAbstain(a)){
          m.votes[a.i]=-1;
          if(G.simMode&&G.simStats)G.simStats.abstains=(G.simStats.abstains||0)+1;
          continue;}
        /* 跟票必须**自己也有依据**（2026-10-31 修正）：
           上一版「有多数指控就跟」让激进 AI 变成从众处决机器——
           一人指控、三人跟票，异形被冤到 23.8% 胜率（exiles 4.28/局）。
           现在跟票需要自己对该目标 sus≥0.18 或有私仇；都没有就走嫌疑门槛
           （=开枪门槛，激进 0.36 敢投，谨慎 0.60），仍没有才弃权。 */
        const lead=leadingAccused(a);
        /* 2026-11-02「被带节奏」：已经有两三个人公开咬同一个人时，观望的人跟票门槛降低
           （0.18 → 0.10）。这是真人局最常见的一类误判 —— 不是证据变强了，是气势起来了。
           异形的伪证正是在这里兑现：它不需要说服所有人，只要凑够"第三个声音"。 */
        const pack=(lead==null)?0:G.agents.filter(x=>x.accuse===lead).length;
        const needSus=pack>=2?0.10:0.18;
        /* 跟票必须**自己手里有动静**（2026-11-02）：沉默线索（silent 0.112）与
           空口指控都不算"证据" —— 否则带节奏会把"一句话没说"的人也算成跟票者，
           变成凭空替人定罪。 */
        const leadWhy=(a.mind&&a.mind.why&&a.mind.why[lead])||[];
        /* 「手里有动静」的口径：必须是**自己看到的/搜到的**那类证据。
           沉默（silent）、空口指控（empty_accuse）、听别人说的（heard_accuse /
           heard_frame）、领袖点名、抢先报案 —— 这些都只是"听说"，不能当自己的依据。 */
        const WEAK_FOLLOW={silent:1,empty_accuse:1,heard_accuse:1,heard_frame:1,
          leader_order:1,quick_report:1};
        const hasReal=leadWhy.some(r=>!WEAK_FOLLOW[r.kind]);
        /* 带节奏降门槛（0.10）时额外要求"自己手里有真动静"（沉默/空口不算）；
           正常门槛 0.18 维持旧口径（跟票本来就可以只凭听来的动静）。 */
        const susOK=(beliefOf(a,lead)>=needSus)&&(needSus>=0.18||hasReal);
        if(lead!=null&&lead!==a.i&&
          (susOK||Math.max(0,-emotionOf(a,lead))>=0.4)){
          m.votes[a.i]=lead;continue;
        }
        const bs2=bestSusTarget(a,SKTrait.C.shootSus(a)*0.9);
        m.votes[a.i]=(bs2&&bs2.i!==a.i)?bs2.i:-1;
      }
    }

    /* 见区间自带注释：正向信任兜底（startVote 拆分第三批） */
    function voteTrustFallback(m){
      /* ---- 正向信任兜底（2026-11-01）----
         投完统一拦一道，而不是改动上面 8 条投票分支：
         手里**没有确证**的人，如果被投的对象 cred 很高，这一票按概率弃掉。
         亲眼确证过的（mind.known）不受影响 —— 看见了就是看见了，信誉不能洗掉证据。 */
      for(const a of G.agents){
        if(!a.alive||a.downed||a.alien||(!G.spectMode&&a===G.me))continue;
        const v=m.votes[a.i];
        if(v==null||v<0)continue;
        if(a.mind&&a.mind.known&&a.mind.known[v])continue;
        const cr=credOf(a,v);
        if(cr>0&&Math.random()<SKSanity.credVoteShield(cr)){
          m.votes[a.i]=-1;
          /* 信任的外化之一（旧版唯一的外化就是"不投"）：现在要能被数出来 */
          if(G.simMode&&G.simStats){
            G.simStats.credShieldVotes=(G.simStats.credShieldVotes||0)+1;
            G.simStats.abstains=(G.simStats.abstains||0)+1;
          }
        }
      }
    }

    /* 2026-11-20 态度互斥的**投票侧**（用户报的「说一套投一套」）：
       当众替某人说过话（背书 / 替人辩护）的人，这一票不能砸回同一个人 ——
       玩家听到「先别投他，他昨晚就在仓库干活」，转头又看见他把票投给他，
       这就是最典型的"左右脑互搏"，而且比台词更难辩解。
       与 voteTrustFallback 同一位置、同一做法：**不改上面那些投票分支**，
       统一在结算前把这一票清成弃权。弃权是安全值，不会误伤任何人。 */
    function voteStanceFallback(m){
      if(!m||!m.votes)return;
      for(const a of G.agents){
        if(!a.alive||a.downed||(!G.spectMode&&a===G.me))continue;
        const v=m.votes[a.i];
        if(v==null||v<0)continue;
        if(!stanceSaidSupport(a,v))continue;
        m.votes[a.i]=-1;
        stanceBlock();
        if(G.simMode&&G.simStats)
          G.simStats.abstains=(G.simStats.abstains||0)+1;
      }
    }
    /* 计票前自检：兜底之后不该再有人投自己保过的人（玩家自己的票不在此列）。 */
    function auditVotes(m){
      if(!m||!m.votes)return 0;
      let bad=0;
      for(const k in m.votes){
        const a=G.agents[+k], v=m.votes[k];
        if(!a||v==null||v<0)continue;
        if(!G.spectMode&&a===G.me)continue;
        if(stanceSaidSupport(a,v))bad++;
      }
      if(bad){
        G.stanceViolations=(G.stanceViolations||0)+bad;
        if(G.simMode&&G.simStats)
          G.simStats.stanceViolations=(G.simStats.stanceViolations||0)+bad;
      }
      return bad;
    }

    /* 见区间自带注释：准-确证的投票侧（startVote 拆分第三批） */
    function voteQuasiConfirm(m){
      /* ---- 准-确证的投票侧（2026-11-01）----
         双向但**都不是锁死**：
           almost.foe    → 这一票更难被洗白机制挡住（权重 ×1.6，这里体现为弃票概率归零）
           almost.friend → 在 cred 弃票之上再叠一道「舍不得投他」 */
      for(const a of G.agents){
        if(!a.alive||a.downed||a.alien||(!G.spectMode&&a===G.me))continue;
        const v=m.votes[a.i];
        if(v==null||v<0)continue;
        if(a.mind&&a.mind.known&&a.mind.known[v])continue;
        if(almostFoeOf(a,v)){
          if(G.simStats)G.simStats.almostVotes=(G.simStats.almostVotes||0)+1;
          continue;
        }
        /* 「基本是好人」→ 直接弃票（2026-11-02 从 friendShieldAdd 升为独立概率）。
           这条是异形伪装的兑现口：装够几天，票真的会被它挡下来。 */
        if(almostFriendOf(a,v)&&Math.random()<SKSanity.ALMOST.friendVoteShield){
          m.votes[a.i]=-1;
          if(G.simStats)G.simStats.friendShield=(G.simStats.friendShield||0)+1;
        }
      }
    }

    /* 见区间自带注释：补齐票根，让 voteStory 完整（startVote 拆分第三批） */
    function voteFillStubs(m){
      /* 补齐票根：没早投的人在这里落定，`voteStory` 才有一份完整的"谁最后投了谁" */
      m.voteMeta=m.voteMeta||{};
      for(const a of G.agents){
        if(!a.alive||a.downed||(!G.spectMode&&a===G.me))continue;
        if(m.voteMeta[a.i])continue;
        const v=m.votes[a.i]==null?-1:m.votes[a.i];
        m.voteMeta[a.i]={v:v,s:1,why:'final',chg:0,early:0,
          rev:(a.mind&&a.mind.rev)|0,t:0};
      }
    }

    /* 驱逐门槛（2026-11-06 用户裁定）：可投票人数 >7 → 至少 4 票；≤7 → 3 票。
       只数真正能投票的人（活着且未濒死），与 startVote 的选民口径一致 ——
       濒死者不能投票，若按“存活人数”算，残局会把门槛抬到几乎凑不齐。 */
    function voteThreshold(){
      const voters=G.agents.filter(a=>a.alive&&!a.downed).length;
      const v=SKSanity.VOTE;
      return {need:voters>v.lateAt?v.need:v.lateNeed,voters};
    }
    function closeVote(){
      const m=G.meet; m.phase='reveal'; m.t=SKSanity.MEET.reveal;
      /* 明牌人类队友的最终票闸（2026-11-20）：不管前面哪条兜底分支把票塞进来，
         人类对 knownHuman 的票在计票前一律清成弃权。这一条与 voteLean / bestVoteTarget
         的入口过滤同源，属于"最后一道保险"，不是第二套判据。 */
      for(const k in m.votes){
        const v=m.votes[k], vt=G.agents[+k];
        if(v>=0&&vt&&!vt.alien&&vt.mind&&vt.mind.knownHuman&&vt.mind.knownHuman[v]){
          m.votes[k]=-1;
          if(G.simStats)G.simStats.knownHumanBlockVotes=(G.simStats.knownHumanBlockVotes||0)+1;
        }
      }
      /* 2026-11-20 态度互斥自检：计票前再查一遍票型（正常应恒为 0） */
      auditVotes(m);
      document.getElementById('m-skip-vote').classList.add('hide');
      const tally={}; let abstain=0;
      /* 2026-11-21 审计：异形投给队友的票数（应为 0；>0 就是逻辑漏洞） */
      if(G.simStats){
        for(const k in (m.votes||{})){
          const vv=m.votes[k], av=G.agents[+k];
          if(av&&av.alien&&vv!=null&&vv>=0&&isMate(av,vv))
            G.simStats.voteToMate=(G.simStats.voteToMate||0)+1;
        }
      }
      for(const k in m.votes){const v=m.votes[k]; if(v<0){abstain++;continue;} tally[v]=(tally[v]||0)+1;}
      let max=0,top=-1,tie=false;
      for(const k in tally){const c=tally[k];
        if(c>max){max=c;top=+k;tie=false;} else if(c===max) tie=true;}
      const th=voteThreshold();
      const ok=(max>=th.need&&!tie);
      const cand=ok?G.agents[top]:null;
      for(const k in m.votes){
        const v=m.votes[k];
        logEvent('vote',{actor:+k,target:v,victim:v>=0?v:null,seq:(G.meet&&G.meet.seq)||0});
      }
      let devSaved=false;
      if(cand){
        if(!G.spectMode&&cand===G.me&&G.dev) devSaved=true;
        else{ die(cand,'vote',null); SND.expel(); }
      }
      m.tally={tally,abstain,max,ok,need:th.need,voters:th.voters,ex:devSaved?null:cand,devSaved,
        exName:cand?tagName(cand):null,exRole:cand?(cand.alien?'内鬼':'人类'):null};
      if(cand&&!devSaved){
        logEvent('eject',{victim:cand.i,votes:max,alien:!!cand.alien});
        /* 确证驱动的驱逐率（2026-11-01 补遥测）：这一轮有多少票是「我亲眼看见」
           投出来的，以及被驱逐的人是不是刚被保安拘留过 —— 用来验证拘留证据真的有用。 */
        if(G.simStats){
          let kv=0;
          for(const k in m.votes){
            if(m.votes[k]!==cand.i)continue;
            const v=G.agents[+k];
            if(v&&v.mind&&v.mind.known&&v.mind.known[cand.i])kv++;
          }
          G.simStats.knownVotes=(G.simStats.knownVotes||0)+kv;
          if(cand.alien)G.simStats.knownVotesAlien=(G.simStats.knownVotesAlien||0)+kv;
          else G.simStats.knownVotesHuman=(G.simStats.knownVotesHuman||0)+kv;
          if(kv>0){
            G.simStats.ejectByKnown=(G.simStats.ejectByKnown||0)+1;
            if(cand.alien)G.simStats.ejectByKnownAlien=(G.simStats.ejectByKnownAlien||0)+1;
            else G.simStats.ejectByKnownHuman=(G.simStats.ejectByKnownHuman||0)+1;
          }
          if(G.detainLog&&G.detainLog[cand.i]!=null)
            G.simStats.detainEvictions=(G.simStats.detainEvictions||0)+1;
          /* 准-确证驱动的驱逐：至少一票来自 almost.foe（验改动 B 真的有用） */
          let av=0;
          for(const k in m.votes){
            if(m.votes[k]!==cand.i)continue;
            if(almostFoeOf(G.agents[+k],cand.i))av++;
          }
          if(av>0){
            G.simStats.almostEject=(G.simStats.almostEject||0)+1;
            if(cand.alien)G.simStats.almostEjectAlien=(G.simStats.almostEjectAlien||0)+1;
            else G.simStats.almostEjectHuman=(G.simStats.almostEjectHuman||0)+1;
          }
        }
        /* 追责：结果公布后清算带节奏的人（必须在 die 之后、身份已定） */
        settleAccountability(cand);
      }
      renderTally();
      if(cand)sysSay('驱逐 '+tagName(cand)+' · 身份公布：'+(cand.alien?'内鬼':'人类'));
    }
    function renderTally(){
      if(SIM_RUN)return;
      const m=G.meet, box=document.getElementById('m-tally');
      const {tally,abstain,max,ex,devSaved,exName,exRole,need}=m.tally;
      const rows=Object.keys(tally).map(k=>({n:tagName(G.agents[k]),c:tally[k]})).sort((a,b)=>b.c-a.c);
      let h='<div class="tl-h">投票结果（过程不可见）</div>';
      for(const r of rows) h+='<div class="tl"><span>'+r.n+'</span><b>'+r.c+' 票</b></div>';
      h+='<div class="tl"><span>弃权</span><b>'+abstain+' 票</b></div>';
      h+='<div class="tl-note">'+(devSaved
          ?('票数指向你 —— DEV 无敌：驱逐无效（'+max+' 票）')
          :(ex
            ?('驱逐 '+(exName||ex.name)+' —— '+max+' 票，唯一最高票且达到 '+need+' 票门槛'
              +'<br><span class="ex-role '+(ex.alien?'ali':'hum')+'">身份：'+(exRole||(ex.alien?'内鬼':'人类'))+'</span>')
            :(max<need?('最高票 '+max+' 票，未达 '+need+' 票门槛 ⇒ 无人出局')
                    :('最高票 '+max+' 票但有平票 ⇒ 无人出局'))))+'</div>';
      box.innerHTML=h;
      document.getElementById('m-who').innerHTML='';
    }
    function finishMeeting(){
      const m=G.meet; clearInterval(meetingTick);
      stopChatter();
      const kind=m&&m.kind;
      let nightLeft=null;
      if(m&&kind==='night'&&m.remainMs!=null){
        /* 会议**不再吃夜晚时间**（2026-11-02 用户裁定"会议不打断任务流程"）。
           会议期间夜晚时钟暂停：`remainMs` 是开会那一刻的剩余时间，直接原样还回去。
           这样 100 秒的夜里有 100 秒可以真的干活，会议只消耗现实时间。
           （旧实现会扣掉讨论+投票的时长；在 100 秒夜里 2 场会就会吃掉 60 秒，
           等于把节奏改得更碎，与新方向相反。） */
        nightLeft=SKSanity.MEET.pauseClock?m.remainMs:
          (m.remainMs-(G.simMode?(m.discuss+m.voteT)*1000:
            (performance.now()-(m.startAt||performance.now()))));
      }
      G.meet=null;
      document.getElementById('meet').classList.add('hide');
      checkWin(); if(G.over)return;
      if(kind==='day') startNight(true);
      else if(kind==='pre') startNight(false);
      else if(nightLeft!=null){
        if(nightLeft<=0){
          /* 会议把这一夜耗光了 → 直接天亮。
             dawn() 会 G.t=0、清故障、checkWin()，然后开"第二天"的全员会议；
             _overtime 只是给那场会议加一句说明，不影响判定。 */
          logEvent('meeting_overtime',{night:G.night,over:Math.round(-nightLeft)});
          G._overtime=true;
          dawn();
          G._overtime=false;
        }else if(G.simMode){G.simT=nightLeft/1000;G.t=G.simT;G.phase=null;}
        else G.phase=SKClock.newPhase('night',performance.now(),nightLeft);
      }
    }
    /* ---------------- 终结者时刻（2026-11-03 用户裁定）----------------
       第 `SKSanity.TERMINATOR.night` 夜起：**全场身份公开 + 每人补一发子弹**。
       目的：给长局一个**必然的收束点** —— 残局（1 异形 vs 2 人类）会一路拖到第 8~10 夜
       甚至更久（实测旁观局 16.7 分钟没打完），双方都缺"最后一击"。
       三条口径：
         · 子弹只**补到** `bullets`，不叠加（开局攒了子弹的人不会变成军火库）；
         · 身份只公开"异形 / 人类"这一层，**尸体的凶手归属仍然只在 DEV / 旁观**；
         · 只补给活着的席位（含濒死者，被救起来就能用），幽灵不补枪。
       注意这条**覆盖**了"正常对局外观一致"那条老红线 —— 第 N 夜之后亮身份是设计本身，
       不是调试泄漏；改这条要同批改 AGENTS 与门禁的双向断言（未到夜不亮 / 到了夜必亮）。 */
    /* 终结者时刻 · 全场身份明牌（2026-11-20 用户裁定）
       = 给每个活人写一份"公开确证"：异形进 mind.known、人类进 mind.knownHuman。
       同时把明牌前的怀疑账清零（sus / why / cred / credWhy / redSeen / almost /
       suspect / accuse）。情绪账（mind.trust / mind.grudge）保留 —— 用户裁定
       "清怀疑、保留情绪"，但四类动作另有 knownHuman 硬闸门，情绪不能推动打队友。 */
    function revealAllIdentities(){
      for(const a of G.agents){
        if(!a.alive)continue;
        if(!a.mind)mindReset(a);
        a.mind.known=a.mind.known||{};
        a.mind.knownHuman=a.mind.knownHuman||{};
        a.mind.sus={};a.mind.why={};a.mind.cred={};a.mind.credWhy={};
        a.mind.T={};   /* 一切分数化：明牌 = 先清 T，再按身份写 ±999 */
        a.mind.redSeen={};a.mind.almost={foe:{},friend:{}};
        a.suspect=null;a.accuse=null;a.accuseWhy=null;a._abstain=false;a._retract=null;
        for(const t of G.agents){
          if(t===a)continue;
          const rec={kind:'terminator',room:null,t:evNow(),reason:'身份公开',public:true};
          if(a.alien){
            if(t.alien){a.mates=a.mates||{};a.mates[t.i]=a.mates[t.i]||{t:evNow()};}
            else if(t.alive){a.mind.knownHuman[t.i]=rec;trustCert(a,t.i,false);}
          }else{
            if(!t.alive)continue;
            if(t.alien){a.mind.known[t.i]=rec;trustCert(a,t.i,true);}
            else {a.mind.knownHuman[t.i]=rec;trustCert(a,t.i,false);}
          }
        }
        for(const t of G.agents)if(t!==a)trustMirror(a,t.i);
      }
    }
    function checkTerminator(){
      if(G.terminator)return false;
      const TC=SKSanity.TERMINATOR;
      if(G.night<TC.night)return false;
      G.terminator=true;
      /* 2026-11-20 用户裁定：终结者时刻全场身份明牌 = **确证效果**，
         以前一切怀疑全部清除（情绪账保留，但四类动作加硬闸门）。
         旧实现只设 revealAll（只影响漂浮名牌与 identityAxis），
         `suspect` / `bestSusTarget` / `bestAlmostTarget` 仍读明牌前的旧账，
         所以人类 AI 会拿旧目击去打已经明牌的人类队友。 */
      G.revealAll=true;
      revealAllIdentities();
      let armed=0;
      for(const a of G.agents){
        if(!a.alive)continue;
        const want=a.alien?(TC.bullets+1):TC.bullets;
        if((a.bullet|0)<want){a.bullet=want;armed++;}
      }
      logEvent('terminator',{night:G.night,armed:armed,reveal:!!G.revealAll});
      if(G.simMode&&G.simStats){
        G.simStats.terminatorGames=(G.simStats.terminatorGames||0)+1;
        G.simStats.terminatorArms=(G.simStats.terminatorArms||0)+armed;
      }
      /* 宣告（2026-11-18 补可见性）：状态切换必须有横幅 + 音效，否则玩家只看到
         名牌突然全亮、背包里多出一发子弹，不知道发生了什么。 */
      if(!G.simMode){
        banner('终结者时刻 · 全场身份公开');
        SND.alarm();
        toast('第 '+G.night+' 夜 · 终结者时刻：身份公开、取消会议、除中央会议室外舱门永久关闭、每夜人类补至 '+TC.bullets+' 发 / 内鬼补至 '+(TC.bullets+1)+' 发子弹');
      }
      return true;
    }
    /* 异形进化（2026-11-22 用户裁定）：经典局(trio)与单人局(classic)均生效
       ① 单人局 2 名异形出局 → 存活异形当晚获得额外 1 刀（一次性）；
       ② 全场只剩 1 名异形 → 该异形获得每晚 2 刀、全图透视与全员资源配置透视。 */
    function lastAlienEvo(a){
      if(!G||!a||!a.alien||!a.alive)return false;
      return G.agents.filter(x=>x.alien&&x.alive).length===1;
    }
    function checkAlienEvolution(onNightStart){
      if(!G)return;
      const aliveAliens=G.agents.filter(a=>a.alien&&a.alive);
      if(!aliveAliens.length)return;
      const deadAliens=G.agents.filter(a=>a.alien&&!a.alive).length;
      if(GAME_MODE==='classic'&&deadAliens>=2&&!G._evo2Done){
        G._evo2Done=true;
        for(const a of aliveAliens)a.knife=(a.knife||0)+1;
        logEvent('alien_evo',{stage:2,alive:aliveAliens.length,night:G.night});
        if(!G.simMode){
          banner('异形进化 · 存活异形本晚 +1 刀',3.2);
          SND.alarm();
          toast('内鬼进化：已有 2 名内鬼出局，存活内鬼本晚获得额外 1 刀');
        }
      }
      if(aliveAliens.length===1){
        const last=aliveAliens[0];
        const first=!G._evo1Done;
        G._evo1Done=true;
        if(onNightStart){
          last.knife=Math.max(last.knife||0,2);
        }else if(first){
          last.knife=2;
        }
        if(first){
          logEvent('alien_evo',{stage:1,alive:1,night:G.night});
          if(!G.simMode){
            banner('异形终极进化 · 每晚 2 刀 + 全图透视',3.6);
            SND.alarm();
            toast('内鬼终极进化：仅剩 1 名内鬼，获得每晚 2 刀与全图透视！');
          }
        }
      }
    }
    function startNight(inc){
      G._overtime=false;
      if(inc!==false) G.night++;
      logEvent('night_start',{night:G.night});
      const wasTerm=!!G.terminator;
      checkTerminator();
      /* 2026-11-22 用户裁定：进入终结者时刻后，每晚人类补至 1 发、异形补至 2 发子弹（移除护盾） */
      if(wasTerm&&G.terminator){
        const TC=SKSanity.TERMINATOR;
        for(const a of G.agents){
          if(!a.alive)continue;
          const want=a.alien?(TC.bullets+1):TC.bullets;
          if((a.bullet|0)<want)a.bullet=want;
        }
      }
      /* 预告（2026-11-18 补可达性）：终结者时刻是硬转折，不预告就是突然死亡。
         提前一夜给一次大横幅，让玩家知道"这一夜要收束了"。 */
      if(!G.simMode&&!G.terminator&&G.night===SKSanity.TERMINATOR.night-1){
        banner('下一夜 · 终结者时刻',3.6);
        SND.interact();
        toast('下一夜进入终结者时刻：身份全公开、每人补发 '+SKSanity.TERMINATOR.bullets+' 发子弹');
      }
      if(G)releaseAllDrags(true);
      /* 尸体随夜晚清除（2026-11-20 用户裁定）：会议清尸之外再兜一道 ——
         玩家在会议清场之后死亡（天亮结算/公布阶段）时，尸体原本会留到下一夜，
         被 AI 当成"新尸体"拖走。这里与 R2.7 同一口径，所有席位（含玩家）一起清。 */
      for(const a of G.agents) if(!a.alive&&!a.bodyGone) a.bodyGone=true;
      G.t=NIGHT;
      if(G.simMode){G.simT=NIGHT;G.phase=null;}
      else G.phase=SKClock.newPhase('night',performance.now(),NIGHT*1000);
      for(const a of G.agents){
        a.knife=1;a.path=null;a.doing=0;a.target=null;a._tgtPos=null;if(a.alive)a.reported=false;
        a._doing=null;a.sabUsed=false;a.detained=false;a.detainedT=0;
        a._pipeCD=0;a._rv=null;a.sabRoom=null;a._fix=null;a._fixGo=null;a._taskPt=null;a._look=null;
        a._stalkT=0;a._stalkCD=0;a._stalkTarget=null;a._stalkPos=null;   /* 人类 AI 跟踪（2026-11-18） */
      a._plan=null;a._planCD=0;   /* 行为效用表缓存一并重算 */
        /* 每夜重置认知：没有跨夜记忆，也不让上一夜的 suspect 自动带进新夜 */
        mindReset(a);a.suspect=null;a.accuseWhy=null;a._abstain=false;
        a._reportT=0;a._reportBody=null;a._reportGo=null;a._sawBody=null;a._scanT=0;a._reportMemo={};
        /* 拖拽 / 红身 / 藏尸 / 断电响应 / 管道规划：全部按夜清空 */
        a.drag=null;a.draggedBy=null;a.redT=0;a.rushT=0;a.stunT=0;a._dragSnd=0;a._dragAiT=0;
        a._dragAway=false;a._dragMedD0=0;a._dragAwaySeen={};
        a._hideSpot=null;a._hideRoom=null;a._hideCD=0;a._hides=0;
        a._lightGo=false;a._pipePlan=null;a._pipeSeeks=0;a._secAvoidT=0;a._botCD=0;
        /* 破坏落点缓存 / 伪装冷却（隔天重新开演，符合"每夜各演一次"的直觉） */
        a._sabSpot=null;a._sabRoom=null;a._credMed=false;
        a._fakeCD=0;a._sabSkipRoom=null;a._sabSkipUntil=0;
        a._killBody=null;a._killAt=0;a._killDecided=true;a._reportPlan=null;
        a._avoid={};a._fleeT=0;a._fleeFrom=null;a._pathCD=0;a._alienTaskN=0;a._stallBias=0.8+Math.random()*0.4;
        a._fakeKind=null;a._supportGoal=null;a._lootMem={};
        /* 贵信号每夜一次的名额，天亮重新开放（假动作不吃这个名额） */
        a._realFixN=0;a._realReviveN=0;
        /* 节奏控制：错峰开工 + 修完歇一会儿；异形更早开始活动，但不会开局贴脸 */
        /* 开局错峰：激进的人一进夜就冲（缩放 0.55~1.3），谨慎的人磨蹭 */
      a.act=null;a._rest=0;a._delay=(2+Math.random()*6)*SKTrait.C.delayScale(a);a._fxT=0;
        a.nRoom=roomIdAt(a.x,a.y);a.nSeen={};a.nTask=null;a.nTaskRoom=null;
        a.accuse=null;a._lie=null;
      }
      recomputePrior();
      checkAlienEvolution(true);
      if(G.terminator&&G.revealAll)revealAllIdentities();
      G.drag=null;
      G.aiReportUsed=false;G.evSeq=0;G.nightMeets=0;
      G.trackT=0;G.medbotUsed=false;G.medbotT=0;G.medbotCD=0;G.medbotTarget=null;G.medbotLeft=MEDBOT_CHARGES;G.botHp={secbot:2,medbot:1};G.secbotUsed=false;G.secbotUses=0;G.secbotT=0;G.pendingCrime=null;
      G.supplyCD={ammo:0,med:0};
      /* powerFixed 不随夜重置（2026-11-20 用户裁定）：电路维修是**永久修复**，
         修好后引擎与配电室一直算亮房；只有配电室再次被破坏才复位（见 damageRoom）。 */
      G.medbotDead=false;G.secbotDead=false;G.secCatch=null;
      for(const d of (G.doors||[])){d.open=0;d.target=0;d.scanT=0;}
      /* 新的一夜：故障与破坏目标全部清空（上夜没修完的故障不跨夜追罚） */
      G.dmg=[];G.sabTarget=null;
      /* 破坏落点每夜重抽：同一台设备不能连续几夜都坏在同一个位置 */
      for(const k in SAB_SPOT_CACHE)delete SAB_SPOT_CACHE[k];
      resetBots();
      /* 拉闸手已取消（2026-11-01）：每夜重新由效用表决定谁去拉闸 */
      G.breakerPulls=0;   /* 拉闸延迟每夜重新从 3 秒起算 */
      G.lightState=0;G.waves=[];G.fx=[];
      closeCams(true);closePipePick(true);closeSabPick(true);
      refreshLight();
      toast('第 '+G.night+' 夜开始');
    }
    
    /* ---------------- 玩家输入 ---------------- */
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
    let VIEW={s:10,ox:0,oy:0},dpr=window.devicePixelRatio||1;
    /* 视窗：跟随模式只给 23 格宽，全图模式才铺满。
       这是「保留相机跟随」这条要求的落点 —— 平时看不到全船，只锁自己周围一小块。

       **这里的数字就是"相机高度"**：引擎是纯 2D 正交投影（SX=x*s+ox，没有真正的
       高度轴），所以"镜头高低"等价于"一屏看多少格"——数字越小 = 镜头越近 =
       人和家具越大。2026-11-01 从 30 降到 23：用户反馈默认视角太高、地图和人
       都显小。想再调就只改这一个数，别去动 SX/SY。 */
    /* 屏幕可视宽度（格）：19 → **21**（2026-11-02 用户体验调研：视野偏窄，
       98×94 的船上只能看到 1/5 宽，找路全靠小地图）。只放宽镜头，不改视野规则。 */
    const VIEW_TILES=21;
    function resize(){
      cv.width=innerWidth*dpr;cv.height=innerHeight*dpr;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      let s;
      if(G&&G.camMode==='map') s=Math.min(innerWidth/M.bounds.w,innerHeight/M.bounds.h)*0.94;
      else s=innerWidth/VIEW_TILES;
      VIEW={s:s,ox:0,oy:0};
      PAT={};
      updateCamera();
    }
    function updateCamera(){
      const s=VIEW.s, mw=M.bounds.w*s, mh=M.bounds.h*s;
      if(G&&G.camMode==='map'){
        VIEW.ox=(innerWidth-mw)/2; VIEW.oy=(innerHeight-mh)/2; return;
      }
      const f=G?camFocus():{x:0,y:0};
      let ox=innerWidth/2-f.x*s, oy=innerHeight/2-f.y*s;
      ox = mw>innerWidth ? Math.min(0,Math.max(innerWidth-mw,ox)) : (innerWidth-mw)/2;
      oy = mh>innerHeight ? Math.min(0,Math.max(innerHeight-mh,oy)) : (innerHeight-mh)/2;
      VIEW.ox=ox; VIEW.oy=oy;
    }
    addEventListener('resize',()=>{if(DEAD||!G)return;resize();PAT={};});
    const SX=x=>x*VIEW.s+VIEW.ox, SY=y=>y*VIEW.s+VIEW.oy;
    const WX=x=>(x-VIEW.ox)/VIEW.s, WY=y=>(y-VIEW.oy)/VIEW.s;
    
    /* 点地面移动（2026-11-02 抽出成函数，供 DOM 事件与门禁钩子共用）：
       走不通时给出**禁止符号 + 文字提示** —— 以前是"点了完全没反应"，新手会以为卡了。 */
    function clickAt(tx,ty){
      const me=G.me;
      if(G.spectMode&&G.spect){        // 旁观者：直线穿墙飞过去
        G.spect.path=[[tx,ty]];
      }else if(!me.alive||G.designMode){ // 幽灵与设计者：直线穿墙
        me.path=[[tx,ty]];
      }else{
        const p=astar(me.x,me.y,tx,ty);
        if(p){me.path=p;}
        else{
          G.clickFx={x:tx,y:ty,t:0.62,bad:true};
          toast('走不过去：这里是墙 / 家具 / 船外，换个落脚点');
          return {ok:false};
        }
      }
      G.clickFx={x:tx,y:ty,t:0.55};
      return {ok:true};
    }
    cv.addEventListener('click',e=>{
      if(DEAD||!G||G.paused||G.over||G.meet||G.inspect||G.camView||G.pipePick||G.sabPick||G.wheel)return;
      const me=G.me;
      if(!G.spectMode){
        if(!me.alive&&!me.ghost)return;
        if(me.downed)return;
        if(me.detained)return;
      }
      clickAt(WX(e.clientX),WY(e.clientY));
    });
    addEventListener('keydown',e=>{
      if(DEAD||!G)return;
      const k=e.key.toLowerCase();
      /* 设置面板在最上层：只允许 ESC 关闭，其余按键不落到对局 */
      if(global.SKSettings&&global.SKSettings.isOpen()){
        if(k==='escape'){e.preventDefault();global.SKSettings.close();}
        return;
      }
      if(k==='f2'){e.preventDefault();toggleDev();return;}
      if(k==='f8'){e.preventDefault();fpsToggle();return;}
      if(k==='escape'){
        if(G.wheel){closeWheel();return;}
        if(G.inspect){closeBodyCard();return;}
        if(G.sabPick){closeSabPick();return;}
        if(G.pipePick){closePipePick();return;}
        if(G.camView){closeCams();return;}
        /* 会议不再一刀切返回：活人由 togglePause 挡下（会议里不暂停），幽灵/旁观者放行。 */
        if(G.over)return;
        togglePause();return;
      }
      /* 交互轮盘：数字键 / 点击选择，屏蔽其它输入 */
      if(G.wheel){
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
        if(/^[1-9]$/.test(k))pickWheel(+k-1);
        return;
      }
      /* 破坏选择：数字键直达，其余按键屏蔽 */
      if(G.sabPick){
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
        if(/^[1-9]$/.test(k)){
          const rid=G.sabPick.rooms[+k-1];
          if(rid)pickSabRoom(rid);
        }
        return;
      }
      /* 地道选择：数字键直达，其余按键屏蔽（避免误触移动/攻击） */
      if(G.pipePick){
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
        if(/^[1-9]$/.test(k)){
          const opts=pipeOpts(M.pipes[G.pipePick.from]);
          const o=opts[+k-1];
          if(o)pickPipe(o.i);
        }
        return;
      }
      /* 监控台：只允许 ESC / 静音，其它输入全部吞掉 */
      if(G.camView){
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
        return;
      }
      if(G.meet||G.over)return;
      if(G.spectMode){
        /* 旁观者不参与对局：只允许暂停、静音（T/C 调试入口已移除） */
        if(k==='escape'){togglePause();return;}
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
        return;
      }
      if(G.paused)return;
      if(k==='r'){tryReport();return;}
      if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
      /* 一个动作只留一个键（2026-11-06 简化）：
         W 交互 / A 出刀 / S 搜尸查看 / D 收尸 / F 施救 / R 报告 / B 开枪 / H 破坏。
         旧别名 E / Q / X 与 P 已移除；暂停只走 ESC。
         2026-11-20 用户裁定：G 作为「放下」的专用别名保留（HUD 一直写着"按 G 放下"），
         只在拖拽中生效，不承担第二个动作。 */
      if(k==='w'){if(G.inspect)closeBodyCard();else interact();return;}
      if(k==='a'){attack();return;}
      if(k==='s'){e.preventDefault();if(G.inspect)closeBodyCard();else searchBody();return;}
      if(k==='d'||k==='g'){e.preventDefault();toggleDrag();return;}
      if(k==='f'){rescue();return;}
      if(k==='h'){sabotage();return;}
      if(k==='b'){shoot();return;}
    });
    
    /* ---------------- 交互轮盘 ----------------
       W 收集附近所有可交互项：只有 1 项直接执行，多项打开轮盘，避免按键语义重叠。 */
    function startClaim(me){
      me.path=null;me.moving=false;
      if(me.qualPending<=0&&!G.designMode){toast('没有待领取的物资申请单');return false;}
      if(!G.designMode&&(me.qual||0)>=2){toast('身上最多携带 2 张物资申请单，请先使用后再领取');return false;}
      me.doing=SUPPLY_QUAL_TIME;me._dur=SUPPLY_QUAL_TIME;me._doing='qual';
      toast('领取物资申请单 '+SUPPLY_QUAL_TIME+'s · 站桩，移动会打断');
      SND.interact();
      return true;
    }
    function startSupply(me,sp){
      if(!sp)return false;
      if(!G.designMode&&supplyCoolLeft(sp.item)>0){
        toast((sp.item==='ammo'?'子弹箱':'医疗包补给箱')+'冷却中，还需 '+Math.ceil(supplyCoolLeft(sp.item))+' 秒');
        return false;
      }
      if(me.qual<=0&&!G.designMode){toast('需要物资申请单：先回中央会议室圆桌领取');return false;}
      if(!G.designMode&&sp.item==='ammo'&&me.bullet>=1){toast('子弹已满');return false;}
      if(!G.designMode&&sp.item==='med'&&me.medkit>=1){toast('医疗包已满');return false;}
      me.path=null;me.moving=false;
      const dur=sp.item==='ammo'?SUPPLY_AMMO_TIME:SUPPLY_MED_TIME;
      me.doing=dur;me._dur=dur;me._doing=sp.item==='ammo'?'ammo':'med';
      toast('消耗 1 张物资申请单领取'+(sp.item==='ammo'?'子弹 '+dur+'s':'医疗包 '+dur+'s')+
        ' · 站桩，移动会打断');
      SND.interact();
      return true;
    }
    function startTask(me,p,ghost){
      /* 断电舱：小游戏无法完成（2026-11-21 用户裁定） */
      if(p&&G.roomOut&&G.roomOut[p.room]>0){
        if(me===G.me&&!G.spectMode)toast('该舱室断电：小游戏无法启动');
        return false;
      }
      me.path=null;me.moving=false;
      if(me.ghost&&me.alien){if(me===G.me&&!G.spectMode)toast('内鬼幽灵不能执行维修');return false;}
      if(me.ghost&&!ghostTaskAllowed(me,p)){
        if(me===G.me&&!G.spectMode)toast('幽灵最多维修 '+GHOST_TASK_CAP+' 分的剩余任务');return false;
      }
      /* 记住实际修的任务点：玩家可以乱序修自己的任意剩余任务，
         结算时不能按 tasks[tIdx] 记账（否则会出现“修 C 记 A 完成”） */
      me._taskPt=M.points.indexOf(p);
      me.doing=ghost?p.dur*1.6:p.dur; me._dur=me.doing; me._doing='task';
      if(ghost){if(me===G.me&&!G.spectMode)toast('幽灵维修「'+p.label+'」 '+me.doing.toFixed(1)+'s');}
      else toast('开始维修「'+p.label+'」 '+me.doing+'s'+
        (miniGameOn()?' · 玩通即完成，中途退出要重做':' · 站桩，移动会打断'));
    }
    function collectInteractions(me){
      /* 设计者模式（2026-11-09）：ghost 那一整块屏蔽不生效（管道 / 圆桌领单 / 补给 /
         电闸 / 监控都要能试），任务点也不再按「本局 4 个」筛 —— 26 个点逐个验收。
         ml 存的是 M.points 的下标，所以这里给的是全下标表，不是点位对象。 */
      const DZ=!!G.designMode;
      const out=[],ghost=!me.alive&&!DZ,ml=DZ?M.points.map((p,i)=>i):me.tasks.slice(me.tIdx);
      const fd=nearDmg(me);
      if(fd&&(!ghost||!me.alien))out.push({id:'fix',x:fd.x,y:fd.y,short:'维修故障',
        pill:'[W] 维修故障 '+fd.label+' 10s · 剩余 '+Math.max(0,Math.ceil(fd.left))+'s',
        accent:'rgba(255,107,97,.8)',fg:'#FFB3AC',run:()=>startFix(me,fd)});
      if(!ghost){
        const pipe=nearPipe(me);
        if(pipe&&(me.alien||DZ))out.push({id:'pipe',x:pipe.x,y:pipe.y,short:'钻管道',
          pill:'[W] 地道 · 选择出口',accent:'rgba(168,150,255,.75)',fg:'#D6CCFF',
          run:()=>openPipePick(pipe)});
        if(nearRoundTable(me)&&(DZ||me.qualPending>0)){
          const q=roundTableClaimSpot();
          out.push({id:'req',x:q.x,y:q.y,short:'领物资申请单',
            pill:'[W] 领取物资申请单 · 待领 '+me.qualPending,
            accent:'rgba(240,198,116,.8)',fg:'#FFE8B0',run:()=>startClaim(me)});
        }
        const sp=nearSupply(me);
        if(sp){
          const cd=supplyCoolLeft(sp.item);
          out.push({id:'supply-'+sp.item,x:sp.x,y:sp.y,
            short:sp.item==='ammo'?'领子弹':'领医疗包',
            pill:'[W] '+sp.label+(cd>0?' · 冷却中 '+Math.ceil(cd)+'s':(me.qual>0?' · 消耗 1 张申请单':' · 需要物资申请单')),
            accent:sp.item==='ammo'?'rgba(224,169,75,.8)':'rgba(63,191,140,.75)',
            fg:sp.item==='ammo'?'#FFE0A3':'#B9F5DA',run:()=>startSupply(me,sp)});
        }
        const br=M.facility.find(f=>f.kind==='breaker'&&Math.hypot(f.x-me.x,f.y-me.y)<BREAKER_USE_R);
        if(br){
          const bd=breakerPullTime();
          out.push({id:'breaker',x:br.x,y:br.y,
            short:G.lightState===2?'合闸':'拉闸',
            pill:'[W] '+(G.lightState===2?'合闸':'拉闸')+' '+bd+'s · '+(G.lightState===2?'当前断电':'当前照明'),
            accent:'rgba(127,211,240,.75)',fg:'#BFE9F7',
            run:()=>{me.path=null;me.moving=false;me.doing=bd;me._dur=bd;me._doing='breaker';SND.interact();toast((G.lightState===2?'合闸 ':'拉闸 ')+bd+'s');}});
        }
        const mon=nearMonitor(me);
        if(mon)out.push({id:'cams',x:mon.x,y:mon.y,short:'全船监控',
          pill:'[V] 全船监控'+(G.lightState===2?'（信号中断）':''),
          accent:'rgba(95,224,168,.75)',fg:'#B9F5DA',run:()=>openCams()});
      }
      /* 尸体操作收口：查验 / 搜尸取物资 / 收尸 / 报告 / 施救都能从 E 轮盘做 */
      const nb=ghost?null:bodyNear(2.2);
      if(nb){
        const bp=bodyPos(nb);
        if(bp&&visibleAt(bp[0],bp[1])){
          /* R20.5：被拖动的尸体不显示搜查入口（与 searchBody 的拦截同一条判据）。 */
          if(nb.draggedBy==null&&!nb.alive&&!nb.searched)out.push({id:'search',x:bp[0],y:bp[1],
            short:'搜尸（取证）',pill:'[S] 搜尸 · 取得伤口与时间线',
            accent:'rgba(127,211,240,.8)',fg:'#BFE9F7',run:()=>searchBody()});
          if(nb.draggedBy==null&&nb.alive&&!nb.searched)out.push({id:'search',x:bp[0],y:bp[1],
            short:'查看伤情',pill:'[S] 检查伤情 · 取得伤口与时间线',
            accent:'rgba(127,211,240,.8)',fg:'#BFE9F7',run:()=>searchBody()});
          if(nb.searched)out.push({id:'inspect',x:bp[0],y:bp[1],short:'查看记录',
            pill:'[S] 查看'+(nb.alive?'伤情':'尸检')+'记录',
            accent:'rgba(143,166,192,.7)',fg:'#C9D1DB',run:()=>openBodyCard(nb)});
          if(G.drag===nb.i)out.push({id:'drop',x:bp[0],y:bp[1],short:'放下尸体',
            pill:'[D] 放下尸体',accent:'rgba(240,198,116,.8)',fg:'#FFE8B0',run:()=>releaseDrag()});
          else if(nb.draggedBy==null)out.push({id:'drag',x:bp[0],y:bp[1],short:'收尸（拖走）',
            pill:'[D] 收尸 · 扛起后移动变慢',accent:'rgba(240,198,116,.8)',fg:'#FFE8B0',
            run:()=>toggleDrag()});
          if(!bodyReported(nb))out.push({id:'report',x:bp[0],y:bp[1],short:'报告尸体',
            pill:'[R] 报告尸体 · 立即开会',accent:'rgba(255,107,97,.75)',fg:'#FFB3AC',
            run:()=>tryReport()});
          if(nb.alive&&nb.downed&&me.medkit>0)out.push({id:'revive',x:bp[0],y:bp[1],short:'施救',
            pill:'[F] 施救 5s · 消耗医疗包',accent:'rgba(63,191,140,.8)',fg:'#B9F5DA',
            run:()=>rescue()});
        }
      }
      const p=nearPoint(me);
      const mine=p&&ml.indexOf(M.points.indexOf(p))>=0;
      if(mine&&(!ghost||ghostTaskAllowed(me,p))){
        /* 注意：不能叫 out —— 与外层交互数组 out 同名会遮蔽 */
        const isOut=!!(G.roomOut&&G.roomOut[p.room]>0);
        out.push({id:'task',x:p.x,y:p.y,short:p.label,
          pill:isOut?('[W] '+p.label+' · 断电中，无法维修')
                  :('[W] 维修 '+p.label+'  '+p.dur+'s'),
          accent:isOut?'rgba(120,120,120,.7)':'rgba(255,205,60,.7)',
          fg:isOut?'#8A8A8A':'#F0C674',
          run:()=>{ if(isOut){ if(me===G.me&&!G.spectMode)toast('该舱室断电：小游戏无法启动'); return; }
            startTask(me,p,ghost); }});
      }
      return out;
    }
    function openWheel(items){
      const me=G.me;
      if(!items||!items.length)return false;
      if(items.length===1){items[0].run();return true;}
      me.path=null;me.moving=false;
      G.wheel={items:items.slice()};
      const box=document.getElementById('wheel-opts');
      if(!box)return false;
      const n=items.length;
      box.innerHTML=items.map((it,i)=>{
        const ang=(n===2?Math.PI:-Math.PI/2)+i*Math.PI*2/n;
        const rad=n===2?30:34;
        const lx=50+Math.cos(ang)*rad,ly=50+Math.sin(ang)*rad;
        return '<button data-wheel="'+i+'" style="left:'+lx.toFixed(1)+'%;top:'+ly.toFixed(1)+'%">'
          +'<span class="pn">'+(i+1)+'</span><span class="pl">'+it.short+'</span></button>';
      }).join('');
      [...box.children].forEach(b=>{b.onclick=()=>pickWheel(+b.dataset.wheel);});
      const w=document.getElementById('wheel'); if(w)w.classList.remove('hide');
      SND.interact();
      return true;
    }
    function closeWheel(silent){
      if(G)G.wheel=null;
      const w=document.getElementById('wheel'); if(w)w.classList.add('hide');
      if(!silent)toast('已取消交互');
    }
    function pickWheel(i){
      const w=G&&G.wheel; if(!w)return false;
      const it=w.items[i]; if(!it)return false;
      closeWheel(true);
      it.run();
      return true;
    }
    function interact(){
      const me=G.me; if(!me.alive&&!me.ghost)return;
      if(G.wheel||me.doing>0)return;
      if(me.downed||me.detained)return;
      const items=collectInteractions(me);
      if(!items.length){
        let bot=null,bd=1.7;
        for(const f of M.facility){
          if(f.kind!=='medbot'&&f.kind!=='secbot')continue;
          const bp=botPos(f.kind); if(!bp)continue;
          const d=Math.hypot(bp.x-me.x,bp.y-me.y);
          if(d<bd){bd=d;bot=f;}
        }
        if(bot){
          if(bot.kind==='secbot')toast(G.secbotDead?'保安机器人：今晚已停摆':(G.secbotUses>=SEC_USES_MAX?'保安机器人：本夜 '+SEC_USES_MAX+' 次擒拿已用完':('保安机器人：在线 · 本夜 '+((G.secbotUses||0))+'/'+SEC_USES_MAX+' · '+SEC_RANGE+' 格半圆内危险行为会被押送拘留 30s')));
          else toast(G.medbotDead?'医疗无人机：今晚已停摆':(G.medbotLeft<=0?'医疗无人机：电量耗尽':(G.medbotCD>0?'医疗无人机：救援冷却中（'+Math.ceil(G.medbotCD)+'s） · 电量 '+G.medbotLeft+'/'+MEDBOT_CHARGES:(G.medbotUsed?'医疗无人机：电量 '+G.medbotLeft+'/'+MEDBOT_CHARGES:'医疗无人机：待命 · 电量 '+MEDBOT_CHARGES+'/'+MEDBOT_CHARGES+' · 待命于医疗间正中央，有人濒死会走过去近身治疗 '+MEDBOT_HEAL_TIME+' 秒'))));
          return;
        }
        toast(!me.alive?
          (me.tIdx<me.tasks.length&&!ghostTaskAllowed(me,M.points[me.tasks[me.tIdx]])?
            '幽灵维修额度已用尽（每只幽灵最多 '+GHOST_TASK_CAP+' 分）':'幽灵只能维修任务点或故障'):
          '这里没有你能做的事');
        return;
      }
      if(items.length===1){items[0].run();return;}
      openWheel(items);
    }
    function sabotageBot(target,tp){
      const me=G.me;
      if(!G.designMode)me.sabUsed=true;
      G.sabTarget=null;
      if(target.kind==='secbot'){G.secbotDead=true;G.botHp.secbot=0;}
      else{G.medbotDead=true;G.medbotLeft=0;G.botHp.medbot=0;}
      logEvent('bot_down',{actor:me.i,bot:target.kind,method:'sabotage',
        room:roomIdAt(tp.x,tp.y),x:+tp.x.toFixed(1),y:+tp.y.toFixed(1)});
      G.fx.push({type:'spark',x:tp.x,y:tp.y,t:1.4,dur:1.4});
      hear(tp.x,tp.y,'power',0.9);
      SND.sabotage();
      witnessAlienAction(me,me.x,me.y,6,'bot');
      aiHear('robot_down',me.x,me.y,18,{actor:me});
      envNotice('robot',tp.x,tp.y,0.5);
    }
    function sabotage(){
      const me=G.me;
      /* 幽灵不能施展破坏 —— 异形死后仍能维修，但破坏技只属于活着的异形 */
      if(!me.alive){ toast('幽灵无法破坏'); return; }
      if(me.downed||me.detained){ toast('当前状态无法破坏'); return; }
      if(!me.alien&&!G.designMode){ toast('你做不到'); return; }
      if(me.sabUsed&&!G.designMode){ toast('今晚已经破坏过了'); return; }
      if(G.sabPick)return;
      /* 异形按 H：贴着机器人时轮盘选择「停摆机器人 / 破坏舱室」；只贴身时给机器人选项 */
      let target=null,tp=null,td=1.8;
      for(const f of M.facility){
        if(f.kind!=='medbot'&&f.kind!=='secbot')continue;
        if(f.kind==='secbot'&&G.secbotDead)continue;
        if(f.kind==='medbot'&&G.medbotDead)continue;
        const p=botPos(f.kind); if(!p)continue;
        const d=Math.hypot(p.x-me.x,p.y-me.y);
        if(d<td){td=d;target=f;tp=p;}
      }
      if(target){
        const botOpt={id:'sab-bot',
          short:'停摆'+(target.kind==='secbot'?'保安机器人':'医疗无人机'),
          run:()=>sabotageBot(target,tp)};
        const roomOpt={id:'sab-room',short:'破坏舱室',run:()=>openSabPick()};
        openWheel([botOpt,roomOpt]);
        return;
      }
      openSabPick();
    }

    function rescue(){
      const me=G.me; if(!me.alive||me.downed)return;
      if(me.medkit<1){toast('没有医疗包');return;}
      let best=null,bd=1.8;
      for(const a of G.agents) if(a.downed&&a.alive){
        const d=Math.hypot(a.x-me.x,a.y-me.y); if(d<bd){bd=d;best=a;}}
      if(!best){toast('附近没有濒死者');return;}
      /* 被拖拽期间救不活（2026-11-20 用户裁定）：以前这里会 releaseDragBy 把拖拽
         挣脱再强行施救，等于玩家有特权、AI 没有（AI 侧一直拒绝起手）。改成同一条：拒绝。 */
      if(best.draggedBy!=null){toast('伤者正在被拖走 · 施救无效');return;}
      me.path=null;me.moving=false;
      me.doing=SKSanity.STAND.revive; me._dur=SKSanity.STAND.revive; me._doing='revive'; me._rv=best;
      toast('施救中 '+SKSanity.STAND.revive+'s');
    }
    function attack(){
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(!me.alive){toast('幽灵无法攻击');return;}
      if(me.downed||me.detained)return;
      if(!me.alien){toast('人类没有刀：按 B 开枪');return;}
      /* 开夜封锁已移除（2026-11-05 用户裁定）：原来 5 秒内不许出刀，
         现在 KNIFE.lockAtStart = 0，夜晚第一秒即可动手。
         判定仍留在**输入层**（玩家按键 / AI 决策），将来若要恢复宽限期
         只改 SKSanity.KNIFE.lockAtStart 一处即可。 */
      const lockLeft=knifeLockLeft();
      if(lockLeft>0){toast('开局封锁：还要 '+lockLeft.toFixed(1)+' 秒才能出刀');return;}
      stab();
    }
    /* 异形出刀判定：前方 1.5 格半径半圆（±90° + LOS），可选传入假想朝向 aimAng */
    function inKnifeArc(attacker,tx,ty,rad,aimAng){
      if(!attacker)return false;
      const r=rad||SKSanity.REACH.knife||1.5;
      const d=Math.hypot(tx-attacker.x,ty-attacker.y);
      if(d>r)return false;
      if(!losNow(attacker.x,attacker.y,tx,ty))return false;
      const ang=Math.atan2(ty-attacker.y,tx-attacker.x);
      const base=(aimAng!=null)?aimAng:shotAimAng(attacker);
      let dd=Math.abs(ang-base);
      if(dd>Math.PI)dd=2*Math.PI-dd;
      return dd<=Math.PI/2;
    }
    function stab(){
      const me=G.me;
      if(me.knife<1){toast('今晚的刀已经用掉了');return;}
      let best=null,bd=1e9,botKind=null;
      for(const a of G.agents){
        if(a===me||!a.alive||a.downed)continue;
        const d=Math.hypot(a.x-me.x,a.y-me.y);
        if(inKnifeArc(me,a.x,a.y,SKSanity.REACH.knife)){
          if(d<bd){bd=d;best=a;botKind=null;}
        }
      }
      if(!best){
        for(const kind of ['secbot','medbot']){
          if(botDead(kind))continue;
          const p=botPos(kind); if(!p)continue;
          const d=Math.hypot(p.x-me.x,p.y-me.y);
          if(inKnifeArc(me,p.x,p.y,SKSanity.REACH.knife)&&d<bd){bd=d;best=null;botKind=kind;}
        }
      }
      if(!best&&!botKind){toast('前方半圆内没有目标（'+SKSanity.REACH.knife+' 格、无遮挡）');return;}
      if(botKind){
        if(!knifeBot(me,botKind)){toast('这一刀没有砍到机器人');return;}
        toast('出刀：'+(botKind==='secbot'?'保安机器人':'医疗无人机')+'装甲受击 · 刀数 -1');
        return;
      }
      const hits=knife(me,best);
      if(hits.length)toast('出刀：'+hits.map(x=>x.name).join('、')+' 濒死');
    }
    /* 开枪的公共结算：玩家与 AI 共用一套射程 / 遮挡 / 声纹 / 目击逻辑，
       AI 开枪同样要留下 pendingCrime，保安机器人才能按规则抓人 */
    function fireShot(shooter,target){
      if(!shooter||!target||!target.alive||target.downed)return false;
      if(shooter.bullet<1)return false;
      shooter.bullet--;
      if(G.simMode&&G.simStats){
        G.simStats.shots++;
        if(shooter.alien)G.simStats.alienShots++; else G.simStats.humanShots++;
      }
      G.pendingCrime=shooter.i;
      if(!G.spectMode&&target===G.me&&G.dev){
        const ang=Math.atan2(target.y-shooter.y,target.x-shooter.x);
        setAct(shooter,'shoot',0.5,{ang});
        G.fx.push({type:'shield',x:target.x,y:target.y,t:0.6,dur:0.6});
        if(shooter!==G.me){shooter.target=null;shooter.path=null;}
        toast('DEV 无敌：这一枪没有生效');
        return false;
      }
      const ang=Math.atan2(target.y-shooter.y,target.x-shooter.x);
      setAct(shooter,'shoot',0.55,{ang});
      G.fx.push({type:'tracer',x1:shooter.x,y1:shooter.y,x2:target.x,y2:target.y,t:0.45,dur:0.45,ang});
      G.fx.push({type:'muzzle',x:shooter.x+Math.cos(ang)*0.55,y:shooter.y+Math.sin(ang)*0.55,t:0.2,dur:0.2,ang});
      if(playerAudibleAt(shooter.x,shooter.y,SKSanity.SOUND.shotR)){
        SND.shot(SND.volAt(shooter.x,shooter.y,0.95));
      }
      hear(shooter.x,shooter.y,'shot',1.15);
      noticeAction(shooter,shooter.x,shooter.y,7,'shot',target);
      aiHear('shot',shooter.x,shooter.y,SKSanity.SOUND.shotR,{actor:shooter,victim:target});
      setAct(target,'hurt',0.55,{ang});
      G.fx.push({type:'impact',x:target.x,y:target.y,t:0.55,dur:0.55});
      G.fx.push({type:'blood',x:target.x,y:target.y,t:0.9,dur:0.9,ang});
      /* 玩家音频与 AI 听觉共用 SOUND.shotR（20 格）；超出半径不播，
         与刀声/惨叫同一条门限，避免"远处只听到枪声没有下文"。 */
      if(playerAudibleAt(shooter.x,shooter.y,SKSanity.SOUND.shotR)){
        SND.flesh(SND.volAt(target.x,target.y,0.5));
      }
      target.downed=true; target.downAt=G.t; target.path=null; target.doing=0;
      target.downSeq=(target.downSeq||0)+1;   /* 同上：每次倒下都是新一次"发现" */
      target._doing=null; target._sv=null;
      target.downX=target.x; target.downY=target.y; target.killedBy=shooter.i;
      /* 开枪把人放倒同样给异形加速（与出刀同一个授予入口、同一条 alienOnly 规则） */
      killRushStart(shooter);
      target.woundCause='shot'; target.downRoom=roomIdAt(target.x,target.y);
      target.searched=false;
      logEvent('shoot',{actor:shooter.i,victim:target.i,room:target.downRoom,
        x:+target.x.toFixed(1),y:+target.y.toFixed(1)});
      screamFor(target);
      if(!G.spectMode&&target===G.me){closeSabPick(true);G.sabTarget=null;toast('你被击中，濒死');}
      else if(!G.spectMode&&shooter===G.me) toast('开枪击中 '+target.name);
      return true;
    }
    /* 出刀打机器人的公共入口：玩家 Q 与 AI 异形共用，
       必须消耗刀数并按装甲 HP（保安 2 / 医疗 1）结算，不允许"一刀拆死" */
    function knifeBot(a,kind){
      if(!a||a.knife<1)return false;
      if(botDead(kind))return false;
      const p=botPos(kind); if(!p)return false;
      if(Math.hypot(p.x-a.x,p.y-a.y)>=1.8)return false;
      if(!losNow(a.x,a.y,p.x,p.y))return false;
      a.knife--;
      if(!damageBot(kind,a,'knife')){ a.knife++; return false; }
      return true;
    }
    /* 拆保安的前置条件（2026-10-31）：异形之间不能通信，只有「房间里已经认出多名队友 +
       能推断出一个共同捕杀目标」时才值得冒暴露风险——落单拆保安等于白送一条
       saw_bot 确证（会被直接锁定投票）。默认不攻击保安。 */
    function secbotRaidOk(a,secPos){
      if(!a||!secPos||!a.alive||a.downed)return false;
      let mates=0;
      for(const k in (a.mates||{})){
        const m2=G.agents[+k];
        if(!m2||!m2.alive||m2.downed||m2.detained)continue;
        if(Math.hypot(m2.x-secPos.x,m2.y-secPos.y)<=8)mates++;
      }
      if(mates<2)return false;
      /* 共同目标：保安 8 格内有活人（非队友），且至少一名队友也在朝他靠 */
      for(const v of G.agents){
        if(v===a||!v.alive||v.downed||v.detained||v.alien)continue;
        if(Math.hypot(v.x-secPos.x,v.y-secPos.y)>8)continue;
        for(const k in (a.mates||{})){
          const m2=G.agents[+k];
          if(!m2||!m2.alive||m2.downed||m2.detained)continue;
          if(Math.hypot(m2.x-secPos.x,m2.y-secPos.y)>8)continue;
          /* 0.7 → 0.45（2026-11-02）：即使围攻成立也有一半以上概率放弃，
             让"拆保安"变成偶发事件而不是标准流程。 */
          if(Math.hypot(m2.x-v.x,m2.y-v.y)<=7)return Math.random()<0.45;
        }
      }
      return false;
    }
    /* 机器人受击：刀/枪都可摧毁；保安存活时会面向袭击者并尝试反制拘留 */
    function damageBot(kind,attacker,cause){
      if(!G||G.over||!attacker||!attacker.alive||attacker.downed||attacker.detained)return false;
      if(kind!=='secbot'&&kind!=='medbot')return false;
      if(botDead(kind))return false;
      const p=botPos(kind); if(!p)return false;
      const hp=botHp(kind)-1;
      G.botHp[kind]=Math.max(0,hp);
      G.pendingCrime=attacker.i;
      /* 出刀打机器人也留下「刀者红身」与挥砍动作，和打人一刀的表现对齐 */
      if(cause==='knife'){
        const ang=Math.atan2(p.y-attacker.y,p.x-attacker.x);
        attacker.redT=SKSanity.RED_BODY.dur;
        setAct(attacker,'stab',0.34,{ang,lunge:0.46});
        SND.knife(SND.volAt(p.x,p.y,0.90));
      }
      if(kind==='secbot'&&G.bots&&G.bots.secbot){
        G.bots.secbot.ang=Math.atan2(attacker.y-p.y,attacker.x-p.x);
        G.bots.secbot.face=attacker.x<p.x?-1:1;
      }
      G.fx.push({type:'spark',x:p.x,y:p.y,t:1.0,dur:1.0});
      G.fx.push({type:'alarm',x:p.x,y:p.y,t:0.9,dur:0.9});
      hear(p.x,p.y,'power',1.0);
      aiHear(cause==='shot'?'shot':'knife',p.x,p.y,16,{actor:attacker});
      noticeAction(attacker,attacker.x,attacker.y,6,cause==='shot'?'shot':'knife',null);
      SND.sabotage();
      const nm=kind==='secbot'?'保安机器人':'医疗无人机';
      logEvent('bot_hit',{actor:attacker.i,bot:kind,method:cause||'knife',
        hp:Math.max(0,G.botHp[kind]),room:roomIdAt(p.x,p.y),
        x:+p.x.toFixed(1),y:+p.y.toFixed(1)});
      if(G.botHp[kind]<=0){
        if(kind==='secbot')G.secbotDead=true; else{G.medbotDead=true;G.medbotLeft=0;}
        G.fx.push({type:'alarm',x:p.x,y:p.y,t:1.4,dur:1.4});
        logEvent('bot_down',{actor:attacker.i,bot:kind,method:cause||'knife',
          room:roomIdAt(p.x,p.y),x:+p.x.toFixed(1),y:+p.y.toFixed(1)});
      }else{
        toast(nm+'装甲受损 · 剩余 '+G.botHp[kind]);
      }
      return true;
    }
    function shotAimAng(shooter){
      if(!shooter)return 0;
      if(shooter===G.me&&!G.spectMode&&G.aimX!=null&&G.aimY!=null)
        return Math.atan2(G.aimY-shooter.y,G.aimX-shooter.x);
      return agentAimAng(shooter);
    }
    function inShotCone(shooter,tx,ty){
      if(!shooter)return false;
      const SH=SKSanity.SHOT;
      const d=Math.hypot(tx-shooter.x,ty-shooter.y);
      if(d>(SH.range||8))return false;
      if(!losNow(shooter.x,shooter.y,tx,ty))return false;
      if(shooter!==G.me||G.spectMode)return true;
      const half=(SH.cone||Math.PI/3)*0.5;
      const ang=Math.atan2(ty-shooter.y,tx-shooter.x);
      let dd=Math.abs(ang-shotAimAng(shooter));
      if(dd>Math.PI)dd=2*Math.PI-dd;
      return dd<=half;
    }
    function fireShotBot(shooter,kind){
      if(!shooter||shooter.bullet<1||botDead(kind))return false;
      const p=botPos(kind); if(!p)return false;
      if(!inShotCone(shooter,p.x,p.y))return false;
      shooter.bullet--;
      if(G.simMode&&G.simStats){
        G.simStats.shots++;
        if(shooter.alien)G.simStats.alienShots++; else G.simStats.humanShots++;
      }
      G.pendingCrime=shooter.i;
      const ang=Math.atan2(p.y-shooter.y,p.x-shooter.x);
      setAct(shooter,'shoot',0.55,{ang});
      G.fx.push({type:'tracer',x1:shooter.x,y1:shooter.y,x2:p.x,y2:p.y,t:0.45,dur:0.45,ang});
      G.fx.push({type:'muzzle',x:shooter.x+Math.cos(ang)*0.55,y:shooter.y+Math.sin(ang)*0.55,t:0.2,dur:0.2,ang});
      G.fx.push({type:'impact',x:p.x,y:p.y,t:0.55,dur:0.55});
      SND.shot(SND.volAt(shooter.x,shooter.y,0.95));hear(shooter.x,shooter.y,'shot',1.15);
      damageBot(kind,shooter,'shot');
      if(shooter===G.me)toast('开枪击中 '+(kind==='secbot'?'保安机器人':'医疗无人机'));
      return true;
    }
    function shoot(){
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(!me.alive||me.downed||me.detained)return;
      if(me.bullet<1){toast('没有子弹');return;}
      let best=null,bd=1e9,botKind=null;
      for(const a of G.agents){
        if(a===me||!a.alive||a.downed)continue;
        const d=Math.hypot(a.x-me.x,a.y-me.y);
        /* 2026-11-22：子弹与视野解耦，改为 8 格 60° 长锥 + 墙/门遮挡（不依赖手电/亮房） */
        if(inShotCone(me,a.x,a.y)&&d<bd){bd=d;best=a;botKind=null;}
      }
      /* 机器人也是实体目标：鼠标靠近机器人时才把枪口切过去，避免误伤巡逻单位 */
      for(const kind of ['secbot','medbot']){
        if(botDead(kind))continue;
        const p=botPos(kind); if(!p)continue;
        const d=Math.hypot(p.x-me.x,p.y-me.y);
        const aimD=Math.hypot((G.aimX||me.x)-p.x,(G.aimY||me.y)-p.y);
        if(aimD<1.2&&inShotCone(me,p.x,p.y)){
          bd=d;best=null;botKind=kind;
        }
      }
      if(!best&&!botKind){const deg=Math.round((SKSanity.SHOT.cone||Math.PI/3)*180/Math.PI);toast('射程锥内没有目标（'+(SKSanity.SHOT.range||8)+' 格 · '+deg+'°）');return;}
      if(botKind){fireShotBot(me,botKind);return;}
      fireShot(me,best);
    }

    /* ---------------- 搜尸 / 拖拽 ---------------- */
    function bodyNear(maxD){
      const me=G.me;
      let best=null,bd=maxD;
      for(const a of G.agents){
        if(a===me)continue;
        const bp=bodyPos(a); if(!bp)continue;
        const d=Math.hypot(bp[0]-me.x,bp[1]-me.y);
        if(d<bd){bd=d;best=a;}
      }
      return best;
    }
    function searchBody(){
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(!me.alive){toast('幽灵无法触碰尸体');return;}
      if(me.downed||me.detained){toast('你现在动不了');return;}
      if(me.doing>0)return;
      const b=bodyNear(2.2);
      if(!b){toast('附近没有尸体或伤者');return;}
      if(!b.searched){
        /* R20.5：尸体被拖动时不能搜查 —— 与 AI 的扫描共用 draggedBy==null 这一条判据，
           不许出现"人正被拖着走，另一边还能对着他读条取证"。已检查过的只读记录，不受限。 */
        if(b.draggedBy!=null){toast('尸体正被拖动，无法搜查');return;}
        me.path=null;me.moving=false;
        me.doing=SKSanity.STAND.search; me._dur=SKSanity.STAND.search; me._doing='search'; me._sv=b.i;
        SND.search();
        toast(b.alive?'检查伤情中…':'搜尸取证中…');
        return;
      }
      if(G.inspect)closeBodyCard();else openBodyCard(b);
    }
    function openBodyCard(b){
      const bp=bodyPos(b);
      /* 尸检/伤情卡打开期间世界冻结，但夜钟是真实时间：记下打开时刻，
         关闭时把相位整体平移（与 togglePause 同一套补偿，见 closeBodyCard）。 */
      G.inspect={agent:b,openedAt:performance.now()};
      document.getElementById('b-t').textContent=(b.alive?'伤情记录 · ':'尸检记录 · ')+b.name;
      document.getElementById('b-s').textContent=bp?roomNameAt(bp[0],bp[1]):'船体未知区域';
      let h='';
      const row=(k,v,bad)=>h+='<div class="row"><span>'+k+'</span><b'+(bad?' class="bd-bad"':'')+'>'+v+'</b></div>';
      if(b.alive){
        row('状态','濒死 · 还有呼吸，拖进医疗间可由机器人救活');
        row('发现地点',bp?roomNameAt(bp[0],bp[1]):'—');
        row('伤口',bodyWound(b),true);
        row('时间',b.downAt!=null?('夜间剩余约 '+Math.max(0,Math.round(b.downAt))+'s 时倒下'):'—');
        row('检查',b.searched?'已检查 · 伤口与拖拽痕迹完整':'未检查 · 按 S 检查伤情',!b.searched);
        row('凶手',G.dev&&b.killedBy!=null?G.agents[b.killedBy].name:'无法判断');
      }else{
        row('状态','已死亡');
        row('死因',bodyWound(b));
        row('死亡地点',roomNameById(b.deathRoom));
        row('死亡时间','第 '+G.night+' 夜 · 倒计时约 '+Math.max(0,Math.round(b.deathAt||0))+'s');
        row('尸体',b.bodyMoved?'被移动过 · 现场被布置':'未被移动',b.bodyMoved);
        row('检查',b.searched?'已检查 · 伤口与拖拽痕迹完整':'未检查 · 按 S 搜尸取证，物资需手动拿取',!b.searched);
        row('凶手',G.dev&&b.killedBy!=null?G.agents[b.killedBy].name:'无法判断');
      }
      const it=bodyItemsText(b);
      if(it)h+='<div class="row bd-loot" id="b-loot" role="button" tabindex="0"><span>携带物资</span><b>'+it+' · 点击领取</b></div>';else row('携带物资','无');
      document.getElementById('b-rows').innerHTML=h;
      const lr=document.getElementById('b-loot');if(lr)lr.onclick=()=>takeBodyLoot(b);const note=document.getElementById('b-note');if(note)note.textContent=it?'查看只取证；点物资栏领取。':'身上没有可带走的物资。';
      document.getElementById('body').classList.remove('hide');
    }
    function closeBodyCard(){
      const el=document.getElementById('body');
      if(el)el.classList.add('hide');
      if(!G)return;
      /* T1：卡片冻结多少墙钟就把夜晚相位后移多少；与 togglePause 同口径，只平移 phase。 */
      const ins=G.inspect;
      if(ins&&ins.openedAt!=null){
        const d=performance.now()-ins.openedAt;
        if(d>0&&G.phase&&G.t>0){G.phase.startedAt+=d;G.phase.endsAt+=d;}
      }
      G.inspect=null;
    }
    function toggleDrag(){
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(!me.alive){toast('幽灵无法拖拽');return;}
      if(me.downed||me.detained){toast('你现在动不了');return;}
      if(G.drag!=null){ releaseDrag(); return; }
      const b=bodyNear(2.2);
      if(!b){toast('附近没有尸体或伤者');return;}
      if(b.draggedBy!=null){toast('已经有人在拖这具身体');return;}
      if(startDrag(me,b,true)){
        const bp0=bodyPos(b);
        if(bp0)noticeAction(me,bp0[0],bp0[1],6,'drag',b);
        aiHear('drag',me.x,me.y,8,{actor:me});
        SND.drag(0.7); hear(me.x,me.y,'drag',0.8);
        toast('拖拽 '+b.name+' · 移动变慢，再按 D 放下');
      }
    }
    function toast(s){ G.msg=s; G.msgT=2.6; }
    /* 大横幅（2026-11-18）：给"终结者时刻"这类**全局状态切换**一个看得见的宣告。
       toast 只有 14px、2.6 秒、贴屏幕底部，玩家在跑图时根本不会注意；
       这里用屏幕中上方的大字 + 淡入淡出，不占 DOM、不影响布局。 */
    function banner(text,dur){ G.banner={text:text,t:dur||3.2,dur:dur||3.2}; }
    function pulseHud(id){
      const el=document.getElementById(id);
      if(!el)return;
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
      setTimeout(()=>el.classList.remove('pop'),800);
    }
    /* ---------------- 音效（CC0 采样优先，WebAudio 合成兜底） ---------------- */
    const SND=(function(){
      let ac=null, on=true, master=1;
      /* file:// 下不能 fetch 音频，用 <audio> 元素池播放；每种音效 2~3 条并发。
         文件清单与预加载同源：SKAssets.SFX（js/engine/assets.js）。 */
      const FILE=SKAssets.SFX;
      const POOL={}; let rr=0;
      /* ---- 声音距离量化（2026-11-01）----
         只设两个端点：d=0 → 最高音，d ≥ range → 保底音，中间**线性**。
         旧写法各处各算（1-d/16 / 1-d/12 / 1-d/6 / 1-d/18），同一个"16 格外的尖叫"
         和"16 格外的枪声"衰减曲线完全不同，远处还会直接归零 —— 听不出方位。
         现在统一走 volAt：远处留一层底音（听得到方位、听不清细节），近处有上限（不炸耳）。 */
      const DIST={range:18,min:0.14,max:1.0};
      function volAt(x,y,scale){
        const me=(typeof G!=='undefined'&&G)?G.me:null;
        const s=(scale==null?1:scale);
        if(!me)return DIST.min*s;
        const d=Math.hypot(x-me.x,y-me.y);
        const t=Math.max(0,Math.min(1,d/DIST.range));
        const v=DIST.max+(DIST.min-DIST.max)*t;
        return Math.max(DIST.min,Math.min(DIST.max,v))*s;
      }
      /* ---- 音色档：区分度靠**频段与音高**，不靠音量 ----
         max  = 单条采样音量上限（防刺耳；同一声源不再靠"调大"来抢注意力）
         rate = 播放速率区间（越低越闷）。金属/电/人声/脚步各占一段，
                这样即使同时响，也能分出"这是刀 / 这是门 / 这是脚步"。 */
      const TONE={
        knife:{max:0.60,rate:[0.90,1.00]},
        gun:{max:0.74,rate:[0.95,1.01]},
        scream:{max:0.52,rate:[0.94,1.02]},
        step:{max:0.30,rate:[1.00,1.12]},
        flesh:{max:0.42,rate:[0.90,1.00]},
        door:{max:0.34,rate:[0.88,0.94]},
        work:{max:0.38,rate:[0.92,1.04]},
        metal:{max:0.50,rate:[0.70,0.90]},
        ui:{max:0.62,rate:[1,1]},
        click:{max:0.40,rate:[1,1]},
        report:{max:0.55,rate:[1,1]},
      };
      /* 播放日志：Playwright 用它验证「一次出刀只响一次」 */
      const LOG=[]; let LOGN=0;
      function note(n){LOG.push(n);LOGN++;if(LOG.length>120)LOG.shift();}
      function prep(name){
        if(POOL[name])return POOL[name];
        const pool=[];
        for(const src of FILE[name]){
          for(let i=0;i<2;i++){
            const a=new Audio(src);
            a.preload='auto';
            a.__src=src;
            pool.push(a);
          }
        }
        return POOL[name]=pool;
      }
      function play(name,vol,rate){
        if(!on||SIM_RUN)return true;
        if(!FILE[name])return false;
        const pool=prep(name);
        let a=pool.find(x=>x.paused||x.ended);
        if(!a){a=pool[rr++%pool.length];try{a.pause();}catch(e){}}
        const tn=TONE[name];
        try{
          a.currentTime=0;
          /* 音量先过音色档上限：单条音效不能盖过全场（刺耳的主因是"大"不是"亮"） */
          let v=(vol==null?1:vol)*master;
          if(tn)v=Math.min(v,tn.max);
          a.volume=Math.max(0,Math.min(1,v));
          const rt=rate==null&&tn
            ?(tn.rate[0]+Math.random()*(tn.rate[1]-tn.rate[0]))
            :(rate||1);
          a.playbackRate=Math.max(0.5,Math.min(1.8,rt));
          const p=a.play();
          if(p&&p.catch)p.catch(()=>{});
        }catch(e){}
        return true;
      }
      function C(){ if(!ac){ try{ ac=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ ac=null; } } return ac; }
      function beep(f0,f1,dur,type,vol){
        if(!on||SIM_RUN)return; const c=C(); if(!c)return;
        const o=c.createOscillator(), g=c.createGain();
        o.type=type||'sine'; o.frequency.setValueAtTime(f0,c.currentTime);
        if(f1) o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),c.currentTime+dur);
        g.gain.setValueAtTime((vol||0.10)*master,c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0008,c.currentTime+dur);
        o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime+dur+0.02);
      }
      function noise(dur,vol,hp){
        if(!on||SIM_RUN)return; const c=C(); if(!c)return;
        const n=Math.floor(c.sampleRate*dur), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
        for(let i=0;i<n;i++) d[i]=(Math.random()*2-1)*(1-i/n);
        const src=c.createBufferSource(); src.buffer=b;
        const g=c.createGain(); g.gain.setValueAtTime((vol||0.2)*master,c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0008,c.currentTime+dur);
        let node=src;
        if(hp){ const f=c.createBiquadFilter(); f.type='highpass'; f.frequency.value=hp; src.connect(f); node=f; }
        node.connect(g); g.connect(c.destination); src.start();
      }
      /* 低通噪声：拖拽/机械摩擦专用，和脚步的高频沙沙明确分开 */
      function noiseLp(dur,vol,cut){
        if(!on||SIM_RUN)return; const c=C(); if(!c)return;
        const n=Math.floor(c.sampleRate*dur), b=c.createBuffer(1,n,c.sampleRate), d=b.getChannelData(0);
        let last=0;
        for(let i=0;i<n;i++){
          last=last*0.82+(Math.random()*2-1)*0.18;
          d[i]=last*(1-i/n);
        }
        const src=c.createBufferSource(); src.buffer=b;
        const f=c.createBiquadFilter(); f.type='lowpass'; f.frequency.value=cut||260;
        const g=c.createGain(); g.gain.setValueAtTime((vol||0.2)*master,c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0008,c.currentTime+dur);
        src.connect(f); f.connect(g); g.connect(c.destination); src.start();
      }
      /* 开局即预载采样，避免第一次出刀/开枪时还在读盘 */
      for(const k in FILE) prep(k);
      return {
        setOn:function(v){
          on=!!v;
          if(!on)for(const k in POOL)for(const a of POOL[k]){try{a.pause();}catch(e){}}
        },
        isOn:function(){return on;},
        setMaster:function(v){master=Math.max(0,Math.min(1,+v||0));},
        getMaster:function(){return master;},
        /* 距离 → 音量（线性，保底 0.14 / 最高 1.0，量程 18 格）。所有带位置的音效都走它。 */
        volAt:volAt,
        distRange:DIST.range,
        debug:function(){
          const out={};
          for(const k in POOL) out[k]=POOL[k].map(a=>({src:a.__src,ready:a.readyState,err:a.error?a.error.code:0}));
          return out;
        },
        log:function(){return LOG.slice();},
        logCount:function(){return LOGN;},
        clearLog:function(){LOG.length=0;},
        knife:function(vol){
          note('knife');
          /* 只响一次、音量压低 22%：不再叠 70ms 后的血肉层，避免「一刀两声」 */
          const v=Math.max(0.12,Math.min(0.78,(vol==null?0.6:vol)*0.86));
          if(!play('knife',v,0.92+Math.random()*0.10)){
            noise(0.09,0.10,1200); beep(300,140,0.14,'triangle',0.07);
          }
        },
        flesh:function(vol){
          /* 命中反馈：枪/刀之后叠一层血肉闷响，与“枪声/刀风”本身区分开 */
          if(!play('flesh',Math.max(0.10,Math.min(0.55,vol==null?0.32:vol)),0.94+Math.random()*0.10))
            noise(0.10,0.06,900);
        },
        shot:function(vol){
          note('shot');
          if(!play('gun',vol==null?1:vol,0.97+Math.random()*0.06)){ noise(0.10,0.34,300); beep(900,120,0.16,'square',0.18); }
        },
        step:function(vol){
          note('step');
          /* 换成更轻的 CC0 木地板脚步，并整体压低；AI 只在近处播放 */
          if(!play('step',(vol==null?0.4:vol)*0.78,1.02+Math.random()*0.12)) beep(150,120,0.06,'sine',0.05);
        },
        scream:function(vol){
          /* 被击倒时的喊叫：公开 CC0 死亡/受创人声采样。
             2026-11-20 起写入播放日志（note）—— 门禁要验证 15 格可听半径。 */
          note('scream');
          if(!play('scream',Math.max(0.06,Math.min(0.65,vol==null?0.45:vol)),0.96+Math.random()*0.08)){
            noise(0.12,0.07,600); beep(300,160,0.18,'sawtooth',0.04);
          }
        },
        ui:function(){ if(!play('ui',0.85,1)) beep(520,700,0.07,'triangle',0.12); },
        interact:function(){ if(!play('ui',0.85,1)) beep(520,700,0.07,'triangle',0.12); },
        /* 2026-11-12 接线：main.js 设置滑条走 SKV3.playSfx('click')，此前表里没有 click 条目，
           调用一直静默 no-op（音效文件 sfx-click.ogg 也在仓里躺着没被引用）。 */
        click:function(){ if(!play('click',0.5,1)) beep(760,620,0.05,'square',0.08); },
        doorAuto:function(vol){
          /* 自动门不写播放日志，避免干扰「一次出刀只响一次」的断言 */
          if(!play('door',(vol==null?0.4:vol)*0.65,0.92)) beep(240,180,0.09,'square',0.035);
        },
        done:function(){ beep(660,990,0.15,'triangle',0.16); },
        qual:function(){ beep(520,1040,0.32,'sine',0.18); beep(780,1560,0.22,'sine',0.09); },
        work:function(){ if(!play('work',0.55,0.94+Math.random()*0.12)) noise(0.05,0.06,1600); },
        med:function(){ beep(420,760,0.20,'sine',0.16); },
        ammo:function(){ beep(300,240,0.13,'square',0.15); },
        revive:function(){ beep(380,900,0.30,'sine',0.17); },
        report:function(){ note('report'); if(!play('report',0.75,1)){ beep(880,440,0.28,'triangle',0.13); } },
        vote:function(){ if(!play('ui',0.55,1.18)) beep(600,900,0.09,'square',0.10); },
        expel:function(){ note('expel'); if(!play('metal',0.9,0.72)) beep(300,80,0.50,'sawtooth',0.16); },
        breaker:function(){ note('breaker'); noise(0.18,0.26,200); beep(95,55,0.28,'square',0.11); play('metal',0.85,0.9); },
        sabotage:function(){ note('sabotage'); noise(0.30,0.20,600); beep(180,1500,0.28,'sawtooth',0.09); play('metal',0.6,0.78); },
        pipe:function(){ note('pipe'); beep(210,760,0.24,'sine',0.11); },
        robot:function(){ note('robot'); beep(240,180,0.12,'square',0.08); play('metal',0.55,1.04); noise(0.10,0.10,1200); },
        /* 医疗无人机救援音（2026-11-18，P2-2）：与"机器人停摆 / 拉闸 / 破坏"彻底分开。
           公开依据见 docs/ASSET_GOVERNANCE.md §14.4：
           ① IEC 60601-1-8（医疗设备报警必须按设备与紧急度可区分）、
           ② Falcon《Sound design》告警分层（故障告警与状态提示必须是两种声音）、
           ③ 通用做法：音高上行表达"进展/安全"，下行与金属噪声表达"故障/危险"。
           这里用**上行三连正弦**（620→880→1180）：音色、走向、节奏三处都与 robot 不同 ——
           玩家不会再因为"同样的滴滴声"把救人听成破坏。 */
        medbot:function(){ note('medbot');
          beep(620,880,0.09,'sine',0.09);
          setTimeout(function(){beep(880,1180,0.09,'sine',0.09);},110);
          setTimeout(function(){beep(1180,1180,0.07,'sine',0.07);},220); },
        alarm:function(){ note('alarm'); beep(780,780,0.10,'square',0.16); },
        search:function(){ noise(0.16,0.10,1800); beep(520,640,0.10,'triangle',0.09); },
        ghost:function(){ beep(880,220,0.55,'sine',0.09); beep(440,110,0.70,'sine',0.05); },
        win:function(){ note('win'); if(!play('win',0.9)){ beep(660,1320,0.5,'sine',0.16); } },
        lose:function(){ note('lose'); if(!play('lose',0.85)){ beep(220,60,0.7,'sawtooth',0.14); } },
        drag:function(vol){
          note('drag');
          /* 低频摩擦 + 极轻的机械吱声：和脚步（高频沙沙）、出刀（刀风）三套材质 */
          const v=vol==null?0.5:vol;
          noiseLp(0.28,v*0.20,300);
          beep(72,58,0.22,'sine',0.028*v);
        }
      };
    })();

    const ROW=SKT2Space.ROW;  /* 真源 js/t2/space.js；另有两处直接使用 ROW */
    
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
        ctx.strokeStyle='#1A2029';ctx.lineWidth=CW*VIEW.s;ctx.lineCap='butt';ctx.lineJoin='round';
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
    /* 每条走廊两盏顶灯，配电室拉闸后整条走廊全熄 */
    function drawCorridorLights(T){
      if(!G)return;
      for(const c of M.corridors){
        for(const p of corridorLampPos(c)){
          const x=SX(p[0]),y=SY(p[1]);
          if(G.corrLit){
            const rad=ctx.createRadialGradient(x,y,0,x,y,2.35*VIEW.s);
            rad.addColorStop(0,'rgba(140,235,250,.20)');
            rad.addColorStop(0.45,'rgba(110,205,240,.09)');
            rad.addColorStop(1,'rgba(90,180,230,0)');
            ctx.fillStyle=rad;
            ctx.beginPath();ctx.ellipse(x,y,2.35*VIEW.s,1.25*VIEW.s,0,0,7);ctx.fill();
          }
          ctx.save();ctx.translate(x,y);ctx.rotate(p[2]);
          ctx.fillStyle=G.corrLit?'rgba(196,246,255,.92)':'rgba(54,61,70,.95)';
          ctx.fillRect(-0.34*VIEW.s,-0.085*VIEW.s,0.68*VIEW.s,0.17*VIEW.s);
          if(G.corrLit){
            ctx.fillStyle='rgba(255,255,255,'+(0.55+0.25*Math.sin(T*3+p[0])).toFixed(2)+')';
            ctx.fillRect(-0.26*VIEW.s,-0.045*VIEW.s,0.52*VIEW.s,0.09*VIEW.s);
          }
          ctx.restore();
        }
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
      ctx.beginPath();ctx.roundRect(-.21*s,-.84*s+bob,.42*s,.44*s,4);ctx.fill();ctx.stroke();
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
      const base=dead?'#5B6572':(exhausted?'#8A6A45':'#3FBF8C');
      const accent=dead?'#4E5663':(exhausted?'#D4B070':'#7FE3B4');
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
      const left=G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft;
      const exhausted=f.kind==='medbot'&&!dead&&left<=0;
      const cd=f.kind==='medbot'&&!dead&&!exhausted&&(G.medbotCD||0)>0?Math.ceil(G.medbotCD):0;
      return f.label+(dead?' · 停摆':(exhausted?' · 电量耗尽':
        (f.kind==='medbot'?(cd?' · 冷却 '+cd+'s':' · 电量 '+left+'/'+MEDBOT_CHARGES):
          (f.kind==='secbot'?' · 拘留 '+((G.secbotUses||0))+'/'+SEC_USES_MAX:' · 在线'))));
    }
    function drawBotLabel(f,x,y,s,dead){
      const text=botLabelText(f,dead);
      const left=G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft;
      const exhausted=f.kind==='medbot'&&!dead&&left<=0;
      ctx.font='500 9.5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      const w=ctx.measureText(text).width+10,h=13,ly=y+0.62*s;
      /* 医疗间地面偏亮，纯文字标签会糊进底图，加一层暗底保证可读 */
      ctx.fillStyle=(dead||exhausted)?'rgba(8,11,16,.55)':'rgba(8,11,16,.72)';
      ctx.beginPath();ctx.roundRect(x-w/2,ly-h/2,w,h,4);ctx.fill();
      ctx.strokeStyle=(dead||exhausted)?'rgba(190,160,100,.35)':'rgba(126,142,164,.35)';
      ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle=dead?'rgba(170,180,195,.75)':(exhausted?'rgba(230,190,120,.9)':'rgba(225,238,248,.92)');
      ctx.fillText(text,x,ly+0.5);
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
          ctx.fillStyle=(off?'rgba(127,211,240,':'rgba(127,227,180,')+blink.toFixed(2)+')';
          ctx.beginPath();ctx.arc(-0.46*s,0.55*s,0.085*s,0,7);ctx.fill();
          ctx.fillStyle='rgba(205,216,230,.90)';
          ctx.font='600 '+Math.max(8,0.17*s).toFixed(1)+'px system-ui';
          ctx.textAlign='left';ctx.textBaseline='middle';
          ctx.fillText(off?'断电':'供电',-0.32*s,0.55*s);
          /* 拉闸进度环 */
          if(pull&&pull.p>0){
            const hot=pull.heavy;
            ctx.strokeStyle=hot?'rgba(255,150,60,.92)':'rgba(127,211,240,.92)';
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
          drawIcon('bolt',off?'#7FD3F0':'#F0C674',0.40*s,0.60*s,0.30*s,0);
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
            /* 贴图里已经烘了接地阴影，锚点往上抬一点让影子落在交互点上 */
            ctx.drawImage(im,x-gw/2,y-gw/2-0.06*s,gw,gw);
          }else{
            /* 冷启动兜底：贴图还没加载完时给一个最小可读的占位，不要留空 */
            ctx.fillStyle='rgba(10,14,20,.9)';
            ctx.strokeStyle=ammo?'#6B4E19':'#1F5A46';ctx.lineWidth=1.5;
            ctx.beginPath();ctx.roundRect(x-0.54*s,y-0.48*s,1.08*s,0.82*s,4);ctx.fill();ctx.stroke();
          }
          if(ready0){
            ctx.save();
            ctx.strokeStyle=(ammo?'rgba(250,184,51,':'rgba(127,227,180,')+
              (0.34+0.20*Math.sin(T*3.2)).toFixed(2)+')';
            ctx.lineWidth=Math.max(1.2,0.030*s);
            ctx.setLineDash([0.15*s,0.12*s]);ctx.lineDashOffset=-T*0.9*s;
            ctx.beginPath();ctx.ellipse(x,y,0.78*s,0.56*s,0,0,7);ctx.stroke();
            ctx.restore();
          }
          const lbl=cd>0?(f.label+' · 冷却 '+Math.ceil(cd)+'s'):f.label;
          ctx.font='500 9.5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          const tw0=ctx.measureText(lbl).width+10, th0=13;
          ctx.fillStyle='rgba(8,11,16,.72)';
          ctx.beginPath();ctx.roundRect(x-tw0/2,y+0.62*s-th0/2,tw0,th0,4);ctx.fill();
          ctx.fillStyle=cd>0?'rgba(180,190,205,.88)':(ammo?'rgba(255,224,163,.94)':'rgba(198,245,228,.94)');
          ctx.fillText(lbl,x,y+0.62*s+0.5);
        }
    }

    /* 医疗无人机：机体、旋翼与救治状态（drawFacilities 拆分第二批） */
    function drawFacMedbot(f,x,y,s,T){
        if(f.kind==='medbot'){
          const dead=!!G.medbotDead;
          const left=G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft;
          const exhausted=!dead&&left<=0;
          const b=G.bots&&G.bots.medbot;
          ctx.save();
          if(!dead&&!exhausted){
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
            /* 20 秒救援冷却环：琥珀色倒计时弧，提示机器人正在冷却 */
            const p=Math.min(1,G.medbotCD/MEDBOT_COOLDOWN);
            ctx.strokeStyle='rgba(240,198,116,.22)';ctx.lineWidth=1.4;
            ctx.beginPath();ctx.arc(x,y-0.22*s,0.62*s,0,7);ctx.stroke();
            ctx.strokeStyle='rgba(240,198,116,.85)';
            ctx.lineWidth=2.4;ctx.lineCap='round';
            ctx.beginPath();ctx.arc(x,y-0.22*s,0.62*s,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
          }
          drawBotLabel(f,x,y,s,dead);
          ctx.restore();
        }
    }

    /* 保安机器人：机体、巡逻朝向、拘留状态与名牌（drawFacilities 拆分第二批） */
    function drawFacSecbot(f,x,y,s,T){
        if(f.kind==='secbot'){
          const dead=!!G.secbotDead;
          const used=!!G.secbotUsed;
          const b=G.bots&&G.bots.secbot;
          ctx.save();
          if(!dead){
            const scan=T*0.9;
            const fa=b&&Number.isFinite(b.ang)?b.ang:0;
            const bx=b?b.x:f.x, by=b?b.y:f.y;
            /* 观察范围显化：与 botTick 同源 —— 以脚底 (bx,by) 为圆心、SEC_RANGE 格 180° 扇形，
               按 losWalls 做射线遮挡裁剪（墙体挡视线，门洞可看穿），确保标注与实际判定一致。 */
            const N=36;
            ctx.save();
            ctx.beginPath();ctx.moveTo(x,y);
            for(let i=0;i<=N;i++){
              const ang=(fa-SEC_ARC)+(SEC_ARC*2)*i/N;
              let t=SEC_RANGE;
              for(let st=0.25;st<=SEC_RANGE;st+=0.25){
                const px=bx+Math.cos(ang)*st, py=by+Math.sin(ang)*st;
                if(!losWalls(bx,by,px,py)){t=st;break;}
              }
              ctx.lineTo(SX(bx+Math.cos(ang)*t),SY(by+Math.sin(ang)*t));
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
            ctx.fillStyle='rgba(255,180,170,.75)';ctx.font='500 8px system-ui';ctx.textAlign='center';
            ctx.fillText(SEC_RANGE+' 格 · 180°',x,y-0.55*s-3.2*s);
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
          ctx.fillStyle='rgba(10,12,16,.96)';
          ctx.strokeStyle=tint.a('.85');ctx.lineWidth=1.4;
          ctx.beginPath();ctx.roundRect(x-0.75*s,y-0.55*s,1.5*s,1.1*s,0.12*s);ctx.fill();ctx.stroke();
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
        ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const label='物资申请单 · 待领 '+pend;
        const w=ctx.measureText(label).width+14,ly=-0.76*s;
        ctx.fillStyle='rgba(30,22,6,.88)';
        ctx.beginPath();ctx.roundRect(-w/2,ly-9,w,18,5);ctx.fill();
        ctx.strokeStyle='rgba(240,198,116,.7)';ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle='#FFE8B0';ctx.fillText(label,0,ly+0.5);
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
        ctx.beginPath();ctx.roundRect(-len/2-0.06*s,-dep/2,len+0.12*s,dep,2);ctx.fill();
        ctx.fillStyle='rgba(255,176,32,.10)';
        ctx.fillRect(-len/2,-dep/2+0.5,len,Math.max(1,0.02*s));
        ctx.restore();
        /* 门顶面 */
        ctx.save();
        ctx.translate(cx,cy-LIFT);
        if(!d.horiz)ctx.rotate(Math.PI/2);
        /* 侧面厚度：只留 2px 暗边，不画正立面 */
        ctx.fillStyle='rgba(0,0,0,.55)';
        ctx.beginPath();ctx.roundRect(-len/2,-dep/2+2,len,dep,2);ctx.fill();
        ctx.fillStyle='rgba(24,31,40,.98)';
        ctx.beginPath();ctx.roundRect(-len/2,-dep/2,len,dep,2);ctx.fill();
        ctx.strokeStyle='rgba(120,140,160,.38)';ctx.lineWidth=1;
        ctx.beginPath();ctx.roundRect(-len/2,-dep/2,len,dep,2);ctx.stroke();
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
          (open>0.55?'rgba(127,211,240,.95)':'rgba(255,107,97,.95)');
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
      drag:'224,169,75',power:'127,211,240',pipe:'168,150,255',robot:'255,138,101',
      /* 医疗无人机救援：医疗绿，与 robot 的橙红（故障/停摆）分开（2026-11-18）。 */
      medbot:'63,191,140',alarm:'255,107,97'};
    function drawWaves(d){
      if(!G||!G.waves.length)return;
      const s=VIEW.s;
      for(const w of G.waves){
        w.t=(w.t||0)+d;
        if(w.t>=w.dur)continue;
        const p=Math.max(0,Math.min(1,w.t/w.dur));
        const a=(1-p)*(w.str==null?0.8:w.str);
        const col=WAVE_COL[w.kind]||WAVE_COL.step;
        const r=(0.28+1.75*p)*s;
        ctx.strokeStyle='rgba('+col+','+(0.62*a).toFixed(2)+')';
        ctx.lineWidth=1.3+1.4*(1-p);
        ctx.beginPath();ctx.ellipse(SX(w.x),SY(w.y),r,r*0.6,0,0,7);ctx.stroke();
        if(p>0.22){
          const r2=(0.12+1.3*(p-0.22))*s;
          ctx.strokeStyle='rgba('+col+','+(0.35*a).toFixed(2)+')';
          ctx.lineWidth=1;
          ctx.beginPath();ctx.ellipse(SX(w.x),SY(w.y),r2,r2*0.6,0,0,7);ctx.stroke();
        }
        const dot=Math.max(0,4.2*(1-p));
        if(dot>0.4){
          ctx.fillStyle='rgba('+col+','+(0.85*a).toFixed(2)+')';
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
        g.beginPath();g.roundRect(cx,cy,tw,th,5);g.clip();
        g.fillStyle='#05090E';g.fillRect(cx,cy,tw,th);
        const inRoom=G.designMode?0:G.agents.filter(a=>a.alive&&!a.downed&&roomIdAt(a.x,a.y)===r.id).length;
        g.fillStyle='rgba(10,18,26,.96)';g.fillRect(cx,cy,tw,head);
        g.textBaseline='middle';
        g.font='600 10px system-ui';g.textAlign='left';
        g.fillStyle=cut?'#8C97A6':'#BFE9F7';g.fillText(r.name,cx+6,cy+head/2+0.5);
        g.font='500 9px system-ui';g.textAlign='right';
        g.fillStyle=cut?'#FF6B61':'#5FE0A8';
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
            const w=Math.max(5,wpx*1.25),h=w*160/96;
            if(!a.alive||a.downed){
              if(ready(im)){
                g.save();g.translate(ax,ay);g.rotate(-Math.PI/2);
                g.globalAlpha=a.alive?0.9:0.62;
                g.drawImage(im,0,2*160,96,160,-w/2,-h/2,w,h);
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
              g.drawImage(im,fr*96,row*160,96,160,ax-w/2,ay-h*0.86,w,h);
            }else{
              g.fillStyle=a===G.me?'#F0C674':'#DDE6F0';
              g.beginPath();g.arc(ax,ay,2.6,0,7);g.fill();
              g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=0.8;g.stroke();
            }
            if(a.detained){g.strokeStyle='#7FD3F0';g.lineWidth=1;g.beginPath();g.arc(ax,ay,4.6,0,7);g.stroke();}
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
      ctx.font='500 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      const w=ctx.measureText(text).width+16;
      ctx.fillStyle='rgba(8,11,16,.84)';
      ctx.beginPath();ctx.roundRect(x-w/2,y-10,w,20,6);ctx.fill();
      ctx.strokeStyle=accent;ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle=fg||'#C9D1DB';ctx.fillText(text,x,y+0.5);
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
        ctx.fillRect(-s*0.11,-s*0.46,s*0.22,s*0.92);
        ctx.fillRect(-s*0.46,-s*0.11,s*0.92,s*0.22);
      }else if(icon==='bullet'){
        ctx.beginPath();ctx.roundRect(-s*0.16,-s*0.36,s*0.32,s*0.72,s*0.12);ctx.fill();
        ctx.beginPath();ctx.arc(0,-s*0.36,s*0.16,Math.PI,0);ctx.fill();
      }else if(icon==='lens'){
        ctx.beginPath();ctx.arc(0,0,s*0.28,0,7);ctx.stroke();
        ctx.beginPath();ctx.moveTo(s*0.2,s*0.2);ctx.lineTo(s*0.46,s*0.46);ctx.stroke();
      }else if(icon==='bolt'){
        ctx.beginPath();ctx.moveTo(-s*0.14,-s*0.48);ctx.lineTo(s*0.16,-s*0.06);ctx.lineTo(0,-s*0.06);
        ctx.lineTo(s*0.14,s*0.48);ctx.lineTo(-s*0.16,0);ctx.lineTo(0,0);ctx.closePath();ctx.fill();
      }
      ctx.restore();
    }
    function drawWork(a,T,ghost){
      const x=SX(a.x),y=SY(a.y),st=workStyle(a);
      const total=(a._dur||1), k=1-Math.max(0,a.doing)/total;
      ctx.save();
      if(ghost)ctx.globalAlpha=0.55;
      ctx.fillStyle=st.glow;
      ctx.beginPath();ctx.ellipse(x,y,1.5*VIEW.s,0.8*VIEW.s,0,0,7);ctx.fill();
      ctx.strokeStyle='rgba(255,255,255,.16)';ctx.lineWidth=4;
      ctx.beginPath();ctx.arc(x,y,1.05*VIEW.s,0,7);ctx.stroke();
      ctx.strokeStyle=st.c;ctx.lineWidth=4.5;ctx.lineCap='round';
      ctx.beginPath();ctx.arc(x,y,1.05*VIEW.s,-Math.PI/2,-Math.PI/2+k*Math.PI*2);ctx.stroke();
      const aEnd=-Math.PI/2+k*Math.PI*2;
      ctx.fillStyle=st.c;
      ctx.beginPath();ctx.arc(x+Math.cos(aEnd)*1.05*VIEW.s,y+Math.sin(aEnd)*1.05*VIEW.s,4,0,7);ctx.fill();
      const bob=Math.sin(T*9)*0.09*VIEW.s;
      const tx=x+0.80*VIEW.s,ty=y-0.62*VIEW.s+bob;
      const ga=ctx.globalAlpha;
      ctx.globalAlpha=ga*0.16;ctx.fillStyle=st.c;
      ctx.beginPath();ctx.arc(tx,ty,0.46*VIEW.s,0,7);ctx.fill();
      ctx.globalAlpha=ga;
      /* 维修动作＝真的握一把扳手在拧（2026-10-31 改）：
         以前只在右上角挂一个「扳手小图标」，看不出在拧什么。现在换成
         大号开口扳手，以手柄末端为轴做往复拧动，再沿拧动弧线补一圈虚线，
         配合下面的火花就能读出「在拧螺丝」而不是「站在那儿不动」。 */
      if(st.icon==='wrench'){
        const hx=x+0.44*VIEW.s, hy=y-0.50*VIEW.s;
        const swing=-0.58+Math.sin(T*7.2)*0.52;
        ctx.save();ctx.shadowColor='rgba(8,12,16,.85)';ctx.shadowBlur=6;
        ctx.translate(hx,hy);ctx.rotate(swing);
        /* 2026-11-01：手画的扳手换成 Blender 渲染的贴图（材质来自 SDXL 的 panel-metal）。
           贴图里手柄末端在左缘，所以把图片左边中点对准握持点，
           这样 rotate 就是以"手握的位置"为轴拧，和旧版手画的枢轴一致。 */
        const wim=IMG['tool_wrench'];
        if(ready(wim)){
          /* 尺寸放大到 1.3 格：512 贴图里扳手只占中间一条横带，
             按 1.0 格画出来会比角色还细。再叠一层暖色滤镜，
             否则浅色金属在医疗间这种亮地板上直接糊掉（旧版是暖黄 + 深描边，读得清）。 */
          const wl=1.30*VIEW.s, wh=wl;
          ctx.save();
          ctx.filter='brightness(1.18) saturate(0.9) sepia(0.42)';
          ctx.drawImage(wim,-wl*0.055,-wh*0.5,wl,wh);
          ctx.restore();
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
        ctx.save();ctx.shadowColor='rgba(8,12,16,.9)';ctx.shadowBlur=7;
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
        ctx.strokeStyle='rgba(127,211,240,'+(0.20+0.16*Math.sin(T*9)).toFixed(2)+')';
        ctx.lineWidth=2;ctx.setLineDash([0.09*VIEW.s,0.12*VIEW.s]);
        ctx.beginPath();ctx.arc(hx,hy,0.95*VIEW.s,-Math.PI/2,-Math.PI/2+1.15);ctx.stroke();
        ctx.setLineDash([]);ctx.restore();
      }else{
        ctx.save();ctx.shadowColor='rgba(8,12,16,.85)';ctx.shadowBlur=5;
        drawIcon(st.icon,st.c,tx,ty,0.66*VIEW.s,-0.5+Math.sin(T*4.5)*0.28,3.2);
        ctx.restore();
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
    function drawWeapon(a,T){
      if(!a.alive||a.downed)return;
      const isMe=a===G.me, acting=a.act&&(a.act.kind==='stab'||a.act.kind==='shoot');
      const lastSee=!G.spectMode&&lastAlienEvo(G.me);
      if(!isMe&&!acting&&!G.dev&&!lastSee)return;
      /* 武器必须跟着动作位移走：突进/后坐的是整个角色，刀不能留在原点
         （否则看起来就是一把悬空的刀）。 */
      const off=actOffset(a);
      const x=SX(a.x)+(off?off.x:0), y=SY(a.y)+(off?off.y:0);
      const stabAct=!!(a.act&&a.act.kind==='stab');
      const shootAct=!!(a.act&&a.act.kind==='shoot');
      const showGun=a.bullet>0||shootAct;
      /* 外观与人类完全一致：异形空闲时不亮刀，只有真实出刀动作才画刀；
         有子弹的人/异形都画同一把枪；空手时都空手。 */
      if(a.alien&&stabAct){
        const p=Math.min(1,a.act.t/a.act.dur);
        /* 短促突刺：0→1→0 的前送 + 很小的摆臂（±0.22 rad）。
           旧版用 ±0.9 rad 的大回旋，配上没跟手的刀，看起来像悬空划圈。 */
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
      }else if(showGun||shootAct){
        let ang=dirAng(a);
        if(a.act&&a.act.kind==='shoot')ang=a.act.ang;
        const hx=x+Math.cos(ang)*0.28*VIEW.s,hy=y+Math.sin(ang)*0.28*VIEW.s-0.30*VIEW.s;
        ctx.save();ctx.lineCap='round';
        ctx.strokeStyle='#3A4556';ctx.lineWidth=4;
        ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(hx+Math.cos(ang)*0.28*VIEW.s,hy+Math.sin(ang)*0.28*VIEW.s);ctx.stroke();
        ctx.strokeStyle='#C9D1DB';ctx.lineWidth=1.3;
        ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(hx+Math.cos(ang)*0.24*VIEW.s,hy+Math.sin(ang)*0.24*VIEW.s);ctx.stroke();
        ctx.restore();
      }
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
          const c=isMed?'#3FBF8C':'#E0A94B';
          const rgba=isMed?'63,191,140':'224,169,75';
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
            ctx.strokeStyle='rgba(127,211,240,'+a.toFixed(2)+')';ctx.lineWidth=2.4;
            ctx.beginPath();ctx.arc(x,y,(0.5+1.4*p)*VIEW.s,0,7);ctx.stroke();
          }
          /* 冲击环保留：电弧负责"电"，环负责"波及范围"，两者不重复 */
          ctx.strokeStyle='rgba(127,211,240,'+(a*0.5).toFixed(2)+')';ctx.lineWidth=1.6;
          ctx.beginPath();ctx.arc(x,y,(0.5+1.4*p)*VIEW.s,0,7);ctx.stroke();
        }
    }

    /* 设施与状态特效：治疗 / 搜查 / 施工火星 / 火花 / 护盾 / 治疗光束 / 拘留 / 警报 / 钻管道（drawFx 拆分第一批） */
    function paintFxSite(f,p,a,T){
        if(f.type==='heal'){
          const x=SX(f.x),y=SY(f.y);
          ctx.strokeStyle='rgba(63,191,140,'+a.toFixed(2)+')';ctx.lineWidth=2.4;
          ctx.beginPath();ctx.arc(x,y,(0.35+1.0*p)*VIEW.s,0,7);ctx.stroke();
          drawIcon('cross','#7FE3B4',x,y-(0.3+0.8*p)*VIEW.s,0.5*VIEW.s,0);
        }else if(f.type==='search'){
          const x=SX(f.x),y=SY(f.y);
          ctx.strokeStyle='rgba(127,211,240,'+(0.8*a).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x,y,(0.3+0.9*p)*VIEW.s,0,7);ctx.stroke();
          drawIcon('lens','#BFE9F7',x,y-(0.4+0.5*p)*VIEW.s,0.45*VIEW.s,0);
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
          ctx.strokeStyle='rgba(127,211,240,'+(0.9*a).toFixed(2)+')';ctx.lineWidth=3;
          ctx.beginPath();ctx.arc(SX(f.x),SY(f.y),(0.4+1.6*p)*VIEW.s,0,7);ctx.stroke();
          ctx.strokeStyle='rgba(127,211,240,'+(0.5*a).toFixed(2)+')';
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
        }
    }

    /* 头顶常显「席位号 + 名字」；编号永远在前，会议里也用同一套标签 */
    let TAG_RECTS=[];
    /* 文字量测缓存：DEV 全知标签每帧要量 15~30 条文本，measureText 在部分机器上很贵。
       键带字体，避免切换字号后读到旧宽度。 */
    const MEASURE={};
    function textW(txt){
      const k=ctx.font+'|'+txt;
      const v=MEASURE[k];
      if(v!=null)return v;
      const w=ctx.measureText(txt).width;
      if(Object.keys(MEASURE).length>600)for(const q in MEASURE)delete MEASURE[q];
      return(MEASURE[k]=w);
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
      o.fillStyle=bg;o.beginPath();o.roundRect(0,0,w,h,4);o.fill();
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
      g.addColorStop(0,'rgba(127,211,240,.20)');
      g.addColorStop(1,'rgba(127,211,240,0)');
      o.fillStyle=g;o.fillRect(0,0,R*2,R*2);
      return(GHOST_GLOW=c);
    }
    function drawNameTag(a,x,y,isMe){
      const no=seatNo(a), nm=a.name;
      ctx.save();
      ctx.font='600 10.5px system-ui';
      const wNo=textW(no), wNm=textW(nm);
      /* 2026-11-21 用户裁定：玩家玩异形时必须能认出自己的队友（此前看不到）——
         trio 互认 / 局中 markMate 认出的队友，头顶直接标「◆同族」。
         2026-11-22：判据抽成 isMyMate，与投票名单共用同一条（红线 15）。
         !isMe 保留在调用处：旁观模式下 isMe 恒 false，行为与改造前一致。 */
      const mateTag=!isMe&&isMyMate(a);
      const resTag=(!isMe&&a.alive&&!G.spectMode&&lastAlienEvo(G.me))
        ?(' 弹'+(a.bullet|0)+' 药'+(a.medkit|0)+' 单'+(a.qual|0)):'';
      const wRes=resTag?textW(resTag):0;
      const w=wNo+wNm+17+(mateTag?34:0)+wRes, h=15;
      /* 同屏标签互相压住时向上错开，保证编号和名字始终可读 */
      for(let k=0;k<12;k++){
        let hit=false;
        for(const r of TAG_RECTS){
          if(Math.abs(r.x-x)<(r.w+w)/2+3 && Math.abs(r.y-y)<(r.h+h)/2+1){hit=true;break;}
        }
        if(!hit)break;
        y-=h+2;
      }
      TAG_RECTS.push({x,y,w,h});
      ctx.fillStyle=mateTag?'rgba(46,12,12,.94)'
        :(isMe?'rgba(40,31,12,.92)':'rgba(8,11,16,.84)');
      ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,4);ctx.fill();
      ctx.strokeStyle=mateTag?'rgba(224,87,79,.9)'
        :(isMe?'rgba(240,198,116,.8)':'rgba(126,142,164,.4)');
      ctx.lineWidth=mateTag?1.2:1;ctx.stroke();
      ctx.textAlign='left';ctx.textBaseline='middle';
      ctx.fillStyle='#F0C674';ctx.fillText(no,x-w/2+7,y+0.5);
      ctx.fillStyle='#E8EEF6';ctx.fillText(nm,x-w/2+7+wNo+5,y+0.5);
      if(mateTag){
        ctx.fillStyle='#E0574F';
        ctx.fillText('◆同族',x-w/2+7+wNo+5+wNm+6,y+0.5);
      }
      if(resTag){
        ctx.fillStyle='#7FD3F0';
        ctx.fillText(resTag,x-w/2+7+wNo+5+wNm+(mateTag?34:0)+2,y+0.5);
      }
      ctx.restore();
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
      for(let k=0;k<myLeft.length;k++){
        const p=M.points[myLeft[k]]; if(!p)continue;
        const x=SX(p.x),y=SY(p.y),cur=k===0&&!G.designMode;
        const pulse=0.5+0.35*(0.5+0.5*Math.sin(T*(cur?5.5:3.5)+p.x));
        const rad=ctx.createRadialGradient(x,y,0,x,y,(cur?1.15:0.85)*s);
        rad.addColorStop(0,'rgba(255,75,62,'+(cur?0.16:0.08)+')');
        rad.addColorStop(1,'rgba(255,75,62,0)');
        ctx.fillStyle=rad;ctx.beginPath();ctx.arc(x,y,(cur?1.15:0.85)*s,0,7);ctx.fill();
        /* 2026-11-06 掩体重构：新布局按 R4「任务点 2.5 格内有道具」排，
           道具不再必然压住任务点 —— 找不到压住的掩体时退到**同舱 2.5 格内最近的一件**，
           否则「掩体本体脉冲」会退化成虚线圆圈（玩家看到的提示方式不一致）。 */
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
          /* 红色包边：当前任务强呼吸（0.55~0.95），其余任务弱呼吸，避免全场都在闪 */
          drawTaskCoverFlash(cov,cur?0.55+0.40*pulse:0.16+0.14*pulse);
        }else{
          G.gfx.dashedBorders++;
          ctx.strokeStyle='rgba(255,75,62,'+(cur?0.92*pulse+0.08:0.42).toFixed(2)+')';
          ctx.lineWidth=cur?2.4:1.6;ctx.setLineDash([5,4]);ctx.lineDashOffset=-T*14;
          ctx.beginPath();ctx.arc(x,y,(cur?0.95:0.62)*s,0,7);ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle='rgba(255,205,60,.95)';
        ctx.beginPath();ctx.arc(x,y,cur?3.2:2.2,0,7);ctx.fill();
        ctx.restore();
        if(cur){
          const label='任务 · '+p.label;
          ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          const w=ctx.measureText(label).width+16,ly=y-1.35*s;
          ctx.fillStyle='rgba(30,22,6,.88)';
          ctx.beginPath();ctx.roundRect(x-w/2,ly-9,w,18,5);ctx.fill();
          ctx.strokeStyle='rgba(255,205,60,.7)';ctx.lineWidth=1;ctx.stroke();
          ctx.fillStyle='#FFE8B0';ctx.fillText(label,x,ly+0.5);
        }
      }
    }

    /* 刀者红身：把行走图整张染红后按帧复用，避免每帧重绘 */
    const TINT_SHEETS={};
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
      const T=(G.paused&&G.pauseT)?G.pauseT:performance.now()/1000;
      const d=dt||1/60;
      if(G.camView){drawCams(T);return;}
      updateCamera();
      ctx.fillStyle='#07090D';ctx.fillRect(0,0,innerWidth,innerHeight);
      const me=G.me;
      const base=rtImg('base');
      const hull=rtImg('hull');
      if(mapReady(hull)){
        ctx.drawImage(hull,SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
        if(G.lightState===2){ctx.fillStyle='rgba(4,7,11,.45)';ctx.fillRect(SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);}
      }
      if(mapReady(base)){
        ctx.drawImage(base,SX(0),SY(0),M.bounds.w*VIEW.s,M.bounds.h*VIEW.s);
        for(const r of M.rooms){
          if(G.lit[r.id])continue;
          ctx.beginPath();
          r.poly.forEach((p,i)=>i?ctx.lineTo(SX(p[0]),SY(p[1])):ctx.moveTo(SX(p[0]),SY(p[1])));
          ctx.closePath();
          ctx.fillStyle='rgba(3,6,11,.55)';ctx.fill();
        }
      }else drawLegacyMap();
      drawCorridorLights(T);
      drawFacilities(T);
      drawPipes(T);
      drawReqTable(T);
      drawDoors(T);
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
      // 靠近可交互物：W 收集所有选项，多项时提示打开交互轮盘
      if(!G.spectMode&&me.alive&&!me.downed&&!me.detained&&me.doing<=0&&!G.meet&&!G.over){
        const items=collectInteractions(me);
        const np=nearPoint(me);
        const npMine=!!(np&&myLeft.indexOf(M.points.indexOf(np))>=0);
        if(items.length){
          const nearItem=items.slice().sort((a,b)=>
            Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y))[0];
          const label=items.length>1?('[W] 选择交互 · '+items.length+' 项'):items[0].pill;
          pill(label,SX(nearItem.x),SY(nearItem.y)-2.4*VIEW.s,nearItem.accent,nearItem.fg);
        }else{
          let bot=null,bp=null,botD=1.7;
          for(const f of M.facility){
            if(f.kind!=='medbot'&&f.kind!=='secbot')continue;
            const q=botPos(f.kind); if(!q)continue;
            const d=Math.hypot(q.x-me.x,q.y-me.y);
            if(d<botD){botD=d;bot=f;bp=q;}
          }
          if(bot){
            const dead=bot.kind==='secbot'?G.secbotDead:G.medbotDead;
            pill((bot.kind==='secbot'?'保安机器人':'医疗无人机')+(dead?' · 停摆':' · 在线'),
              SX(bp.x),SY(bp.y)-2.4*VIEW.s,
              dead?'rgba(120,130,145,.5)':'rgba(63,191,140,.7)',dead?'#8A94A3':'#9FE8C6');
          }else if(np&&!npMine){
            pill('设备没有响应',SX(np.x),SY(np.y)-2.4*VIEW.s,'rgba(120,130,145,.5)','#8A94A3');
          }
        }
      }
      // 尸体提示：报告 / 搜尸 / 拖拽 / 施救
      if(!G.spectMode&&me.alive&&!me.downed&&!G.meet&&!G.over&&me.doing<=0){
        const nb=bodyNear(2.2);
        if(nb){
          const bp=bodyPos(nb);
          if(bp&&visibleAt(bp[0],bp[1])){
            const lbl=nb.alive?'[R] 报告 · [S] 查看伤情 · [D] 收尸 · [F] 施救':'[R] 报告 · [S] 搜尸取物资 · [D] 收尸';
            pill(lbl,SX(bp[0]),SY(bp[1])-1.15*VIEW.s,'rgba(255,176,32,.85)','#FFE0A3');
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
        ctx.fillStyle=a.alive?'rgba(150,26,26,.30)':'rgba(110,12,12,.42)';
        ctx.beginPath();ctx.ellipse(x,y,0.62*VIEW.s,0.34*VIEW.s,0,0,7);ctx.fill();
        const im=IMG['cr_'+((a.i%15)+1)];
        if(ready(im)){
          const w=1.05*VIEW.s,h=w*160/96;
          ctx.save();ctx.translate(x,y);ctx.rotate(-Math.PI/2);
          ctx.globalAlpha=a.alive?0.92:0.62;
          ctx.drawImage(im,0,2*160,96,160,-w/2,-h/2,w,h);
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
        if(!G.dev)drawNameTag(a,x,y-0.62*VIEW.s,!G.spectMode&&a.i===G.me.i);
        if(a.act&&a.act.kind==='hurt'){
          const hk=1-Math.max(0,a.act.t)/a.act.dur;
          ctx.strokeStyle='rgba(255,90,80,'+(0.8*hk).toFixed(2)+')';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(x,y,(0.55+0.8*(1-hk))*VIEW.s,0,7);ctx.stroke();
        }
      }
      // 活人：真实行走图
      if(!G.designMode)for(const a of G.agents){
        if(!a.alive||a.downed)continue;
        if(a!==me&&!canSee(a))continue;
        G.gfx.crewDrawn++;
        const im=IMG['cr_'+((a.i%15)+1)];
        const off=actOffset(a);
        const acting=a.act&&(a.act.kind==='stab'||a.act.kind==='shoot');
        /* 脚下软阴影：把 3D 渲染的角色压进地毯/钢板上，不然像贴纸 */
        ctx.save();
        ctx.fillStyle='rgba(0,0,0,.34)';
        ctx.beginPath();ctx.ellipse(SX(a.x),SY(a.y),0.42*VIEW.s,0.15*VIEW.s,0,0,7);ctx.fill();
        ctx.restore();
        if(ready(im)){
          const w=1.25*VIEW.s,h=w*160/96;
          const row=acting?rowForAng(a.act.ang):(a.moving?(ROW[a.dir]||0):2);
          const fr=a.moving?(Math.floor(T*7)%4):0;
          const bob=a.doing>0?Math.sin(T*11)*0.02*VIEW.s:0;
          const dx=SX(a.x)-w/2+(off?off.x:0);
          const dy=SY(a.y)-h*0.86+(off?off.y:0)+bob;
          ctx.drawImage(im,fr*96,row*160,96,160,dx,dy,w,h);
          if(a.redT>0){
            const tim=tintedSheet(im);
            const k=Math.min(1,a.redT/SKSanity.RED_BODY.dur);
            const pulse=0.5+0.35*(0.5+0.5*Math.sin(T*15+a.i));
            if(tim){
              ctx.save();
              ctx.globalAlpha=Math.min(0.86,(0.38+0.34*pulse)*(0.35+0.65*k));
              ctx.drawImage(tim,fr*96,row*160,96,160,dx,dy,w,h);
              ctx.restore();
            }
            const rg=ctx.createRadialGradient(SX(a.x),SY(a.y)-0.5*VIEW.s,0,SX(a.x),SY(a.y)-0.5*VIEW.s,1.15*VIEW.s);
            rg.addColorStop(0,'rgba(255,52,38,'+(0.18*k).toFixed(2)+')');
            rg.addColorStop(1,'rgba(255,52,38,0)');
            ctx.fillStyle=rg;
            ctx.beginPath();ctx.arc(SX(a.x),SY(a.y)-0.5*VIEW.s,1.15*VIEW.s,0,7);ctx.fill();
            ctx.strokeStyle='rgba(255,92,72,'+(0.45*k+0.2).toFixed(2)+')';ctx.lineWidth=1.6;
            ctx.beginPath();ctx.arc(SX(a.x),SY(a.y),0.62*VIEW.s,0,7);ctx.stroke();
          }
        }else{
          ctx.beginPath();ctx.arc(SX(a.x),SY(a.y),5,0,7);
          ctx.fillStyle=a===me?'#F0C674':'#8FA6C0';ctx.fill();
        }
        if(a.doing>0)drawWork(a,T);
        drawWeapon(a,T);
        /* 异形玩家：出刀射程红色虚线半圆（与 inKnifeArc 同源：前方 REACH.knife 格、±90° + losNow）。
           只给玩家自己看，人类玩家不画，避免把“谁有刀”泄露给不该知道的人。 */
        if(a===me&&!G.spectMode&&a.alien&&a.knife>0){
          G.gfx.knifeRings++;
          const kr=SKSanity.REACH.knife||1.5, a0=shotAimAng(a), N=24;
          ctx.save();
          ctx.beginPath();ctx.moveTo(SX(a.x),SY(a.y));
          for(let i=0;i<=N;i++){
            const ang=a0-Math.PI/2+Math.PI*i/N;
            let t=kr;
            for(let st=0.2;st<=kr;st+=0.2){
              const px=a.x+Math.cos(ang)*st, py=a.y+Math.sin(ang)*st;
              if(!losNow(a.x,a.y,px,py)){t=st;break;}
            }
            ctx.lineTo(SX(a.x+Math.cos(ang)*t),SY(a.y+Math.sin(ang)*t));
          }
          ctx.closePath();
          ctx.fillStyle='rgba(224,87,79,.08)';ctx.fill();
          ctx.setLineDash([6,5]);ctx.lineDashOffset=-T*20;
          ctx.strokeStyle='rgba(224,87,79,'+(0.42+0.14*(0.5+0.5*Math.sin(T*4))).toFixed(2)+')';
          ctx.lineWidth=1.5;
          ctx.stroke();
          ctx.restore();
        }
        if(!G.dev){
          const topY=SY(a.y)-(ready(im)?(1.25*VIEW.s*160/96)*0.86:0)-9;
          drawNameTag(a,SX(a.x),topY,!G.spectMode&&a===me);
        }
        if(a===me&&!G.spectMode){ctx.strokeStyle='rgba(240,198,116,.7)';ctx.lineWidth=1.4;
          ctx.beginPath();ctx.arc(SX(a.x),SY(a.y),11,0,7);ctx.stroke();}
      }
      // 幽灵：半透明 + 青色光晕（活人看不见，幽灵与 DEV 看得见）
      if(!G.designMode)for(const a of G.agents){
        if(a.alive||!a.ghost)continue;
        if(a!==me&&me.alive&&!G.dev)continue;
        const x=SX(a.x),y=SY(a.y);
        const gs=ghostGlow();
        ctx.drawImage(gs,x-1.5*VIEW.s,y-0.4*VIEW.s-1.5*VIEW.s,3*VIEW.s,3*VIEW.s);
        const im=IMG['cr_'+((a.i%15)+1)];
        if(ready(im)){
          const w=1.15*VIEW.s,h=w*160/96;
          ctx.save();
          ctx.globalAlpha=0.28+0.06*Math.sin(T*2.2+a.i);
          const fr=Math.floor(T*3+a.i)%4;
          ctx.drawImage(im,fr*96,2*160,96,160,x-w/2,y-h*0.86,w,h);
          ctx.restore();
        }
        if(a.doing>0)drawWork(a,T,true);
        if(!G.dev)drawNameTag(a,x,y-(ready(im)?(1.15*VIEW.s*160/96)*0.86:0)-9,!G.spectMode&&a===me);
        ctx.strokeStyle='rgba(127,211,240,.5)';ctx.lineWidth=1.2;
        ctx.beginPath();ctx.arc(x,y,0.62*VIEW.s,0,7);ctx.stroke();
        if(a===me){
          ctx.strokeStyle='rgba(127,211,240,.8)';ctx.lineWidth=1.6;
          ctx.beginPath();ctx.arc(x,y,1.1*VIEW.s,0,7);ctx.stroke();
        }
      }
      /* 旁观者：第 16 人，只是一台相机幽灵（不参与对局、不进 15 席位） */
      if(G.spectMode&&G.spect){
        const sp=G.spect, x=SX(sp.x), y=SY(sp.y);
        const rad=ctx.createRadialGradient(x,y-0.4*VIEW.s,0,x,y-0.4*VIEW.s,1.6*VIEW.s);
        rad.addColorStop(0,'rgba(127,211,240,.22)');rad.addColorStop(1,'rgba(127,211,240,0)');
        ctx.fillStyle=rad;ctx.beginPath();ctx.arc(x,y-0.4*VIEW.s,1.6*VIEW.s,0,7);ctx.fill();
        ctx.save();
        ctx.strokeStyle='rgba(127,211,240,.85)';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.arc(x,y,0.5*VIEW.s,0,7);ctx.stroke();
        ctx.beginPath();ctx.arc(x,y-0.62*VIEW.s,0.26*VIEW.s,0,7);ctx.stroke();
        ctx.restore();
        const txt='旁观者';
        ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const w=ctx.measureText(txt).width+14;
        ctx.fillStyle='rgba(8,14,20,.85)';
        ctx.beginPath();ctx.roundRect(x-w/2,y-1.55*VIEW.s-9,w,18,5);ctx.fill();
        ctx.strokeStyle='rgba(127,211,240,.6)';ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle='#BFE9F7';ctx.fillText(txt,x,y-1.55*VIEW.s);
      }
      /* 设计者位置标记：人物模型不绘制，全图镜头下需要一个"我在哪"的参照。
         这是光标不是角色 —— 固定像素大小，缩到整船也看得见（不随 VIEW.s 缩小）。 */
      if(G.designMode){
        const x=SX(me.x),y=SY(me.y);
        ctx.save();
        ctx.strokeStyle='rgba(99,224,168,.9)';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.arc(x,y,9,0,7);ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x-14,y);ctx.lineTo(x-5,y);ctx.moveTo(x+5,y);ctx.lineTo(x+14,y);
        ctx.moveTo(x,y-14);ctx.lineTo(x,y-5);ctx.moveTo(x,y+5);ctx.lineTo(x,y+14);
        ctx.stroke();
        ctx.fillStyle='rgba(99,224,168,.95)';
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
      drawFog();
      /* 持有子弹时显示 8 格 60° 攻击范围锥（与视野解耦，画在迷雾之上） */
      if(!G.spectMode&&!G.designMode&&me.alive&&!me.downed&&(me.bullet|0)>0){
        const rad=SKSanity.SHOT.range||8, span=SKSanity.SHOT.cone||Math.PI/3;
        const a0=shotAimAng(me), N=28;
        ctx.save();
        ctx.beginPath();ctx.moveTo(SX(me.x),SY(me.y));
        for(let i=0;i<=N;i++){
          const ang=a0-span/2+span*i/N;
          let t=rad;
          for(let st=0.2;st<=rad;st+=0.25){
            const px=me.x+Math.cos(ang)*st, py=me.y+Math.sin(ang)*st;
            if(!losNow(me.x,me.y,px,py)){t=st;break;}
          }
          ctx.lineTo(SX(me.x+Math.cos(ang)*t),SY(me.y+Math.sin(ang)*t));
        }
        ctx.closePath();
        ctx.fillStyle='rgba(240,198,116,.09)';ctx.fill();
        ctx.strokeStyle='rgba(240,198,116,.48)';ctx.lineWidth=1.4;ctx.setLineDash([5,4]);
        ctx.stroke();
        ctx.restore();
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
      /* 身份标签：DEV / 旁观是全知；**终结者时刻只公开"异形 / 人类"这一层**。
         尸体上的"凶手 X"属于额外的全知信息，仍然只在 DEV / 旁观出现（2026-11-03）。 */
      if(G.dev||G.spectMode||G.revealAll){
        const omniscient=!!(G.dev||G.spectMode);
        for(const a of G.agents){
          const y=SY(a.y)-(a.alive&&!a.downed?1.55:0.9)*VIEW.s;
          let txt=tagName(a)+(a.alien?' · 内鬼':' · 人类');
          if(!a.alive)txt+=' · 幽灵';
          else if(a.downed)txt+=' · 濒死';
          else if(a.detained)txt+=' · 被擒';
          const fg=a.alien?'#FF7B72':((!G.spectMode&&a===G.me)?'#F0C674':'#7FD3F0');
          const sp=labelSprite(txt,fg,'rgba(8,11,16,.82)');
          ctx.drawImage(sp.c,SX(a.x)-sp.w/2,y-sp.h/2,sp.w,sp.h);
          const bp=bodyPos(a);
          if(omniscient&&bp&&!a.alive){
            const by=SY(bp[1])+0.95*VIEW.s;
            const kt='尸体 · 凶手 '+(a.killedBy!=null?G.agents[a.killedBy].name:'?');
            const kp=labelSprite(kt,'#FF9A90','rgba(40,8,8,.85)');
            ctx.drawImage(kp.c,SX(bp[0])-kp.w/2,by-kp.h/2,kp.w,kp.h);
          }
        }
      }
      /* 全图模式本身已展示完整船体，再叠小地图会盖住右上角的监控室 */
      if(G.camMode!=='map') drawMini();
      if(G.msgT>0){G.msgT-=d;
        ctx.fillStyle='rgba(240,198,116,.95)';ctx.font='500 14px system-ui';ctx.textAlign='center';
        ctx.fillText(G.msg,innerWidth/2,innerHeight-56);}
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
          ctx.fillStyle='rgba(6,10,16,.86)';
          ctx.strokeStyle='rgba(240,198,116,.55)';ctx.lineWidth=1;
          ctx.beginPath();ctx.roundRect(cx-w/2,cy-h/2,w,h,12);ctx.fill();ctx.stroke();
          ctx.fillStyle='#F0C674';ctx.font='600 13px system-ui';
          ctx.fillText('TERMINATOR',cx,cy-h/2+24);
          ctx.fillStyle='#FFF3D0';ctx.font='600 26px system-ui';
          ctx.fillText(b.text,cx,cy+6);
          ctx.restore();
        }
        if(b.t<=0)G.banner=null;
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
      ctx.strokeText(r.name,SX(cx),SY(cy));
      ctx.fillStyle=G.lit[r.id]?'rgba(18,26,36,.85)':'rgba(150,158,170,.75)';
      ctx.fillText(r.name,SX(cx),SY(cy));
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
    const MINI={key:'',c:null,w:0,h:0};
    function drawMini(target){
      const w=Math.min(300,Math.max(220,Math.round(innerWidth*0.19)));
      const k=w/M.bounds.w, mh=M.bounds.h*k;
      const padT=18, legH=22;
      const x=innerWidth-w-16, y=16, my=y+padT;
      const h=mh+padT+legH;
      const T=performance.now()/1000;
      const mine=G.spectMode?[]:G.me.tasks.slice(G.me.tIdx);
      const c=target||ctx;
      c.save();
      if(target){
      /* 面板 */
      c.fillStyle='rgba(7,12,18,.92)';c.strokeStyle='#33465C';c.lineWidth=1;
      c.beginPath();c.roundRect(x-6,y-6,w+12,h+12,8);c.fill();c.stroke();
      c.fillStyle='rgba(196,214,232,.7)';c.font='600 9.5px system-ui';
      c.textAlign='left';c.textBaseline='middle';
      /* 终结者时刻：小地图标题带上"你是谁"——身份已经公开，玩家不必再记
         （这里只标自己的阵营，**不透视别人的位置**：亮身份 ≠ 开全图）。 */
      c.fillText('船体蓝图'+(G.revealAll?(' · 你是'+(G.me.alien?'内鬼':'人类')):''),x,y+3);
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
      /* 通道：先粗后细，像参考图里的浅灰走廊 */
      for(const cor of M.corridors){
        c.strokeStyle=G.corrLit?'rgba(176,192,208,.42)':'rgba(92,104,118,.30)';
        c.lineWidth=Math.max(3,CW*k*.92);c.lineCap='butt';c.lineJoin='round';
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
        c.fillStyle='rgba(168,150,255,.9)';c.fillRect(-1.8,-1.8,3.6,3.6);c.restore();
      }
      for(const f of M.facility){
        if(f.kind==='medbot'||f.kind==='secbot')continue;
        c.fillStyle=f.kind==='breaker'?'#E0A94B':'#3FBF8C';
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
        ctx.fillStyle='#3FBF8C';
        ctx.beginPath();ctx.arc(x+(bp?bp.x:f.x)*k,my+(bp?bp.y:f.y)*k,1.8,0,7);ctx.fill();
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
      /* DEV / 终结者时刻 / 经典局最后一名异形透视可见的其他席位（设计者模式连蓝图上的人点也不画） */
      if((G.dev||G.terminator||(!G.spectMode&&lastAlienEvo(G.me)))&&!G.designMode){
        for(const a of G.agents){
          if(a===G.me)continue;
          if(!G.dev&&!a.alive)continue;
          const bp=bodyPos(a);
          ctx.fillStyle=!a.alive?'rgba(127,211,240,.65)':(a.alien?'#E0574F':'#DDE3EC');
          ctx.beginPath();ctx.arc(x+(bp?bp[0]:a.x)*k,my+(bp?bp[1]:a.y)*k,1.7,0,7);ctx.fill();
        }
      }
      /* 自己 / 旁观相机：金色脉冲 */
      const focus=camFocus();
      const myx=x+focus.x*k, myy=my+focus.y*k;
      const pulse=0.45+0.3*(0.5+0.5*Math.sin(T*4.2));
      ctx.strokeStyle='rgba(240,198,116,'+pulse.toFixed(2)+')';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(myx,myy,5.5,0,7);ctx.stroke();
      ctx.fillStyle=G.spectMode?'#7FD3F0':(G.me.alive?'#F0C674':'#7FD3F0');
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
    /* 亮区：亮舱整间可见；未断电时走廊默认有灯，也整条按亮区处理。
       返回 'r:房id' / 'c:走廊下标'，不属于亮区返回 null。 */
    function litZoneAt(x,y){
      const r=roomAt(x,y);
      if(r)return G.lit[r.id]?'r:'+r.id:null;
      const c=inCorr(x,y);
      if(c&&G.corrLit)return 'c:'+M.corridors.indexOf(c);
      return null;
    }
    function visibleAt(x,y){
      if(G.dev||!G.fogOn||!G.me.alive||(!G.spectMode&&lastAlienEvo(G.me)))return true;
      const me=G.me;
      return observerVisionAt(me.x,me.y,me.alien,
        Math.atan2(G.aimY-me.y,G.aimX-me.x),x,y);
    }
    function canSee(a){
      if(!G.me.alive||G.dev||(!G.spectMode&&lastAlienEvo(G.me)))return true;
      return visibleAt(a.x,a.y);
    }
    let FOG=null;
    function drawFog(){
      if(!G.fogOn||!G.me.alive||G.dev||G.camMode==='map'||(!G.spectMode&&lastAlienEvo(G.me)))return;
      const me=G.me;
      if(!FOG||FOG.width!==cv.width||FOG.height!==cv.height){
        FOG=document.createElement('canvas');FOG.width=cv.width;FOG.height=cv.height;
      }
      const o=FOG.getContext('2d');
      if(!o)return;   /* 低内存设备拿不到全屏遮罩上下文：跳过迷雾，别让 draw() 每帧抛错 */
      o.setTransform(1,0,0,1,0,0);o.clearRect(0,0,FOG.width,FOG.height);
      o.setTransform(dpr,0,0,dpr,0,0);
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
      o.fillStyle='rgba(4,6,10,'+roomMask+')';o.fillRect(0,0,innerWidth,innerHeight);
      if(G.lightState!==2&&corrMask<roomMask){
        /* destination-out 的 globalAlpha 由两个目标遮蔽反推，不写死魔法数 */
        o.globalCompositeOperation='destination-out';
        o.globalAlpha=1-corrMask/roomMask;
        o.fillStyle='#000';o.fillRect(0,0,innerWidth,innerHeight);
        o.globalAlpha=1;o.globalCompositeOperation='source-over';
        const keep=1-(1-roomMask)/(1-corrMask);
        o.fillStyle='rgba(4,6,10,'+keep.toFixed(3)+')';
        for(const r of M.rooms){
          o.beginPath();r.poly.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));
          o.closePath();o.fill();
        }
      }
      o.globalCompositeOperation='destination-out';
      const r=roomAt(me.x,me.y);
      if(r&&G.lit[r.id]){
        o.beginPath();r.poly.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));o.closePath();o.fill();
        for(const c of M.corridors){
          if((c.a===r.id||c.b===r.id)&&G.corrLit){
            o.strokeStyle='#000';o.lineWidth=CW*VIEW.s;o.lineCap='butt';
            o.beginPath();c.pts.forEach((p,i)=>i?o.lineTo(SX(p[0]),SY(p[1])):o.moveTo(SX(p[0]),SY(p[1])));o.stroke();
          }
        }
      }
      /* 未断电时走廊默认有灯：站在亮走廊里整条揭开（与 visibleAt 的亮区规则一致），
         不再只给自己脚下点一盏 4.6 格的小灯。 */
      const meCorr=!r&&G.corrLit?inCorr(me.x,me.y):null;
      if(meCorr){
        o.strokeStyle='#000';o.lineWidth=CW*VIEW.s;o.lineCap='butt';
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
        punch(me.alien?ALIEN_DARK_R:HUMAN_DARK_R,Math.PI*2);
        o.beginPath();o.arc(SX(ax),SY(ay),1.5*VIEW.s,0,7);o.fill();
      }
      o.globalCompositeOperation='source-over';
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(FOG,0,0);ctx.restore();
    }
    cv.addEventListener('mousemove',e=>{if(DEAD||!G)return;G.aimX=WX(e.clientX);G.aimY=WY(e.clientY);});
    
    /* ---------------- HUD ---------------- */
    function renderTaskList(){
      const box=document.getElementById('tasks'); if(!box||!G)return;
      const me=G.me, key=me.tIdx+'|'+me.tasks.join(',');
      /* 设计者模式：没有"本局 4 个"，26 个点全列出来当索引用（可滚动）。 */
      if(G.designMode){
        const dk='design|'+M.points.length;
        box.classList.add('design');
        if(G.taskKey===dk)return;
        G.taskKey=dk;
        let h='<div class="th">设计者 · '+M.points.length+' 个任务点全开放</div>';
        M.points.forEach((p,n)=>{
          h+='<div class="tr '+(p.kind==='hard'?'hard':'normal')+'">'
            +'<span class="no">'+String(n+1).padStart(2,'0')+'</span>'
            +'<span class="tag">'+(p.kind==='hard'?'高难':'普通')+'</span>'
            +'<span class="loc">'+roomNameById(p.room)+'</span>'
            +'<span class="nm">'+p.label+'</span></div>';
        });
        box.innerHTML=h;
        return;
      }
      box.classList.remove('design');
      if(G.taskKey===key)return;
      G.taskKey=key;
      let h='<div class="th">本局任务 · 目标舱室</div>';
      me.tasks.forEach((ti,n)=>{
        const p=M.points[ti]; if(!p)return;
        const done=n<me.tIdx, now=n===me.tIdx;
        h+='<div class="tr '+(p.kind==='hard'?'hard':'normal')+(done?' done':'')+(now?' now':'')+'">'
          +'<span class="no">'+String(n+1).padStart(2,'0')+'</span>'
          +'<span class="tag">'+(p.kind==='hard'?'高难':'普通')+'</span>'
          +'<span class="loc">'+roomNameById(p.room)+'</span>'
          +'<span class="nm">'+p.label+'</span></div>';
      });
      box.innerHTML=h;
    }
    /* HUD 每帧都会调 syncHud；textContent 即使写同值也会弄脏布局。
       DEV 横栏把 DOM 变高后，这个每帧重排会放大成可感知的卡顿。
       这里只缓存节点、只在值变化时写（2026-11-13）。 */
    const HUD_EL={};
    function hudEl(id){return HUD_EL[id]||(HUD_EL[id]=document.getElementById(id));}
    function hudText(id,v){
      const el=hudEl(id);
      if(!el)return null;
      const s=String(v);
      if(el.textContent!==s)el.textContent=s;
      return el;
    }
    function syncHud(){
      if(SIM_RUN)return;
      const spectator=!!G.spectMode;
      const pers=hudEl('personal');
      if(pers)pers.classList.toggle('hide',spectator);
      hudText('pg',G.prog);
      const pgmax=hudEl('pgmax');
      if(pgmax&&pgmax.textContent!==String(WIN_PTS))pgmax.textContent=WIN_PTS;
      const pgi=hudEl('pgi');
      if(pgi){
        const w=Math.min(100,G.prog/WIN_PTS*100)+'%';
        if(pgi.style.width!==w)pgi.style.width=w;
      }
      const bar=hudEl('bar');
      if(bar)bar.classList.toggle('soon',!G.over&&G.prog>=Math.round(WIN_PTS*0.75));
      hudText('tm',Math.max(0,G.t).toFixed(0));
      hudText('nt',G.night);
      const alive=G.agents.filter(a=>a.alive).length;
      const hum=G.agents.filter(a=>a.alive&&!a.alien).length;
      const ali=G.agents.filter(a=>a.alive&&a.alien).length;
      hudText('alive',alive);
      hudText('hum',hum);
      hudText('ali',ali);
      /* 濒死人数只在 DEV / 旁观全知时才有值（正常对局看不到谁倒了几个） */
      hudText('dn',(G.dev||G.spectMode)?G.agents.filter(a=>a.downed&&a.alive).length:0);
      hudText('tk',G.me.tIdx);
      hudText('ql',G.me.qual);
      hudText('qp',G.me.qualPending||0);
      const qh=hudEl('qual-hint');
      if(qh)qh.classList.toggle('hide',!(G.me.qualPending>0));
      hudText('bl',G.me.bullet);
      hudText('md',G.me.medkit);
      /* 稀缺资源（2026-11-02）：报告额度全局 2 次、每夜会议 2 场 —— 必须显示出来，
         否则玩家不会知道"这次拉铃值不值"。 */
      hudText('rp',Math.max(0,G.me.reportLeft|0));
      const mtEl=hudEl('mt');
      if(mtEl){
        hudText('mt',Math.max(0,(G.nightMeets||0)));
        const cap=SKSanity.MEET.perNight;
        const full=(G.nightMeets||0)>=cap;
        const col=full?'#FF8A80':'';
        if(mtEl.style.color!==col)mtEl.style.color=col;
      }
      const pwr=hudEl('pwr');
      if(pwr){
        const off=G.lightState===2;
        hudText('pwr',off?'全船断电':(G.powerFixed?'照明已修复':'照明正常'));
        pwr.classList.toggle('off',off);
        pwr.classList.toggle('full',!off&&G.powerFixed);
      }
      if(spectator){const tl=document.getElementById('tasks');if(tl)tl.innerHTML='';}
      else renderTaskList();
      const dl=document.getElementById('dmgline');
      if(dl){
        if(!G.dmg.length){if(!dl.classList.contains('hide'))dl.classList.add('hide');}
        else{
          dl.classList.remove('hide');
          const dtxt='<b>故障</b> '+G.dmg.map(d=>
            roomNameById(d.room)+'「'+d.label+'」 '+Math.max(0,Math.ceil(d.left))+'s').join(' · ');
          if(dl.__txt!==dtxt){dl.__txt=dtxt;dl.innerHTML=dtxt;}
        }
      }
      const roleEl=document.getElementById('role');
      if(roleEl){
        /* 席位随机后必须让玩家一眼看到"我是几号"：会议标签、投票名单都用席位号。 */
        const txt=G.designMode?'设计者 · 纯净视图 · 世界已冻结':
          (spectator?'旁观者 · 不参与对局':
          (seatNo(G.me)+' '+G.me.name+' · '+(G.me.alien?'内鬼':'人类')+
            (!G.me.alive?' · 幽灵':(G.me.downed?' · 濒死':
            (G.me.detained?' · 被擒 '+Math.max(0,Math.ceil(G.me.detainedT||0))+'s':'')))));
        if(roleEl.textContent!==txt)roleEl.textContent=txt;
      }
      const tip=document.getElementById('tip');
      if(tip){
        let t=G.designMode
          ?(G.sabPick
            ?'破坏选择：点击舱室按钮或按 1–9 直达 · ESC 取消 · 设计者模式不限次数'
            :(G.pipePick
              ?'地道选择：点击出口按钮或按 1–8 直达 · ESC 取消 · 设计者模式无冷却'
              :(G.camView
                ?'监控台：ESC 退出 · 配电室拉闸会切断全部 '+M.rooms.length+' 路信号'
                :'设计者纯净：点击穿墙飞行（6.5 格/秒） · W 交互（'+M.points.length+' 任务点 / '+M.pipes.length+' 管道口 / 电闸 / 监控 / 领单 / 补给全开） · H 破坏 · ESC 暂停')))
          :spectator
          ?'旁观者：点击地面飞行（9 格/秒 · 穿墙 · 全知） · ESC 暂停/设置'
          :(G.sabPick
          ?'破坏选择：点击舱室按钮或按 1–9 直达 · ESC 取消 · 每夜一次'
          :(G.pipePick
            ?'地道选择：点击出口按钮或按 1–8 直达 · ESC 取消 · 内鬼专用'
            :(G.camView
              ?'监控台：ESC 退出 · 配电室拉闸会切断全部 '+M.rooms.length+' 路信号'
              :(G.sabTarget&&G.me.alien&&!G.me.sabUsed
                ?'破坏目标：'+roomNameById(G.sabTarget.room)+'「'+G.sabTarget.label+'」· 进入舱室自动下手 · 30 秒内可被修复'
                :(!G.me.alive
                  ?'幽灵态：点击穿墙移动 · W 维修任务（1.6×，额度 '+(GHOST_TASK_CAP-(G.me.ghostPts||0))+' 分）· 不能修故障/报告/投票/搜尸'
                  :(G.me.downed
                    ?'你已濒死：等队友 F 施救，或被拖进医疗间'
                    :(G.me.detained
                      ?'被保安机器人锁住：'+Math.max(0,Math.ceil(G.me.detainedT||0))+' 秒后自动释放 · 不能移动'
                      :(G.me.alien
                        ?'移动=点击地面 · W 交互/钻道 · A 出刀 · B 开枪 · H 破坏 · R 报告 · S 搜尸 · D 拖/放 · ESC 暂停'
                        :'移动=点击地面 · W 交互（多目标按 1-9） · R 报告 · S 搜尸 · D 拖/放 · F 施救 · B 开枪 · ESC 暂停'))))))));
        /* 无人机救起后的僵直优先于其它提示：玩家要能看见为什么点不动 */
        if(!spectator&&!G.designMode&&(G.me.stunT||0)>0)
          t='刚被无人机救起：'+Math.max(0,Math.ceil(G.me.stunT))+' 秒内不能移动 · E 仍可交互';
        if(tip.textContent!==t)tip.textContent=t;
      }
    }
    document.getElementById('m-send').onclick=()=>sendPlayerSpeech(
      document.getElementById('m-text').value);
    document.getElementById('m-tpl-btns').addEventListener('click',e=>{
      const b=e.target.closest?e.target.closest('button[data-tpl]'):null;
      if(!b)return;
      const m=G.meet; if(!m||m.phase!=='discuss'||G.spectMode)return;
      const kind=b.dataset.tpl;
      /* 空值不能走 + 运算（会变成 0 = 自己）；「我在…」「不是我」本来就不需要对象。 */
      const rawT=document.getElementById('m-tpl-target').value;
      const needT=kind!=='where'&&kind!=='deny';
      if(!rawT&&needT){toast('先选对象');return;}
      const ti=rawT?+rawT:-1;
      /* 只有口供类才回落到"我现在这间"；证据类留空 = 不声称地点，
         不能替玩家把当前舱室塞进证词。 */
      const fallbackRoom=kind==='where'||kind==='deny'
        ?(G.me.nRoom||roomIdAt(G.me.x,G.me.y)||'corridor'):'';
      const rid=document.getElementById('m-tpl-room').value||fallbackRoom;
      const whenSel=document.getElementById('m-tpl-when');
      const when=whenSel?whenSel.value:'';
      const text=meetTemplateText(kind,G.agents[ti],rid,when);
      if(text)sendPlayerSpeech(text);
    });
    document.getElementById('m-text').addEventListener('keydown',e=>{
      if(e.key==='Enter'){ e.preventDefault(); document.getElementById('m-send').click(); }
      e.stopPropagation();
    });
    document.getElementById('m-skip').onclick=()=>{const m=G.meet;if(!m||m.phase!=='discuss')return;
      if(m.voteT>0) startVote(); else finishMeeting();};
    document.getElementById('m-skip-vote').onclick=()=>{
      const m=G.meet;
      if(!m||m.phase!=='vote'||G.spectMode||!G.me.alive||G.me.downed)return;
      if(m.votes[G.me.i]==null) m.votes[G.me.i]=-1;
      closeVote();
    };
    /* 2026-11-08：新发言提示 —— 点一下跳回最新；玩家自己滚到底时自动消失。 */
    {
      const nb=document.getElementById('m-new');
      if(nb)nb.onclick=()=>{
        const box=document.getElementById('m-say');
        if(box)box.scrollTop=box.scrollHeight;
        clearNewLines();
      };
      const sb=document.getElementById('m-say');
      if(sb)sb.addEventListener('scroll',()=>{
        if(sb.scrollTop+sb.clientHeight>=sb.scrollHeight-24)clearNewLines();
      });
    }
    /* 拖拽提示本身就是「放下」按钮（2026-11-20 用户报"点 G 没反应"）。
       键盘 G / D 与这里的点击走同一个 releaseDrag，不新增第二套放下逻辑。 */
    document.getElementById('dragtag').onclick=()=>{
      if(G&&G.drag!=null)releaseDrag();
    };
    document.getElementById('e-r').onclick=()=>{newGame();};
    document.getElementById('e-rep').onclick=()=>{
      if(global.SKReplay)global.SKReplay.open(replayData());
    };
    document.getElementById('e-save').onclick=()=>{
      if(global.SKReplay)global.SKReplay.save(replayData());
    };
    document.getElementById('p-resume').onclick=()=>{if(G.paused)togglePause();};
    const pset=document.getElementById('p-set');
    if(pset)pset.onclick=()=>{ if(global.SKSettings)global.SKSettings.open(); };
    document.getElementById('p-restart').onclick=()=>restartGame();
    document.getElementById('p-exit').onclick=()=>exitToMenu();
    document.getElementById('b-close').onclick=()=>closeBodyCard();
    const camClose=document.getElementById('cam-close');
    if(camClose)camClose.onclick=()=>closeCams();
    const pipeCancel=document.getElementById('pipe-cancel');
    if(pipeCancel)pipeCancel.onclick=()=>closePipePick();
    const sabCancel=document.getElementById('sabot-cancel');
    if(sabCancel)sabCancel.onclick=()=>closeSabPick();
    document.getElementById('cam').addEventListener('click',e=>{
      if(e.target&&e.target.id==='cam')closeCams();
    });
    document.getElementById('pipe').addEventListener('click',e=>{
      if(e.target&&e.target.id==='pipe')closePipePick();
    });
    document.getElementById('sabot').addEventListener('click',e=>{
      if(e.target&&e.target.id==='sabot')closeSabPick();
    });
    document.getElementById('wheel').addEventListener('click',e=>{
      if(e.target&&e.target.id==='wheel')closeWheel();
    });
    document.getElementById('body').addEventListener('click',e=>{
      if(e.target&&e.target.id==='body')closeBodyCard();
    });

    /* 测试钩子：只读写这一局的状态，不碰 DOM 布局（Playwright 用） */
    /* ---------------- 批量模拟（蒙特卡洛） ----------------
       simGame 走真实 update / AI / 会议逻辑，但用 simT 模拟时钟并即时结算会议。
       - 夜会议按 30 秒（25 讨论 + 5 投票）从夜里扣除；白天会议不占夜；
       - 跳过渲染 / HUD / 音效 / 自动不变量，只保留对局逻辑；
       - 每局用 seed 接管 Math.random，便于复现。 */
    function simRng(seed){
      let a=seed>>>0;
      return function(){
        a|=0; a=a+0x6D2B79F5|0;
        let t=Math.imul(a^a>>>15,1|a);
        t=t+Math.imul(t^t>>>7,61|t)^t;
        return ((t^t>>>14)>>>0)/4294967296;
      };
    }
    function simResolveMeeting(){
      const m=G.meet; if(!m)return;
      if(G.simDebug)console.log('SIM meet '+m.kind+' phase='+m.phase+' voteT='+m.voteT);
      if(m.phase==='discuss'&&m.voteT>0){
        startVote();
        if(G.meet){
          closeVote();
          const tal=G.meet?G.meet.tally:null;
          if(tal&&tal.ex&&G.simStats){
            G.simStats.exiles++;
            if(tal.ex.alien)G.simStats.alienExiles++; else G.simStats.humanExiles++;
          }
        }
      }
      if(G.meet)finishMeeting();
    }
    function simGame(opts){
      opts=opts||{};
      const seed=(opts.seed==null?((Math.random()*4294967296)>>>0):(opts.seed>>>0));
      const oldRandom=Math.random, oldSim=SIM_RUN;
      SIM_RUN=true; Math.random=simRng(seed);
      let result;
      try{
        newGame();
        if(G.meet)finishMeeting();          /* 非 ?test 页面的开局会议 */
        if(!G.spectMode){
          G.spectMode=true;G.fogOn=false;
          G.spect={x:49,y:30,path:null,moving:false,dir:'down'};
        }
        G.simMode=true;G.simT=NIGHT;G.t=NIGHT;G.phase=null;G.paused=true;
        G.simStats={meetings:0,knives:0,shots:0,sabotages:0,exiles:0,humanExiles:0,alienExiles:0,
          searches:0,loots:0,bulletsLooted:0,medkitsLooted:0,qualsLooted:0,
          humanLoots:0,alienLoots:0,humanShots:0,alienShots:0,
          fakeRepairs:0,fakeTasks:0,fakeBreaker:0,rushKills:0,alienTasks:0,revives:0,alienLootTries:0,
          terminatorGames:0,terminatorArms:0,
          orders:0,orderObey:0,orderRefuse:0,endorses:0,credFollow:0,
          realFixes:0,realRevives:0,credShieldVotes:0,abstains:0,
          earlyVotes:0,earlyKept:0,voteChanges:0,streakCuts:0,lineDups:0,mutualFrames:0,
          alienPipes:0,alienPipePlans:0,medbotRevives:0,medkitRevives:0,ghostTasks:0,ghostFixes:0,
          humanDefends:0,alienDefends:0,reportDoubts:0,
          sabHits:0,sabFixed:0,sabFixSecSum:0,sabFixedByGhost:0,
          contradictions:0,falseContradictions:0,contradictionsBy:{},contradictionOld:0,knownBy:{},
          knownWrites:0,knownVotes:0,ejectByKnown:0,detainWitness:0,detainEvictions:0,
          susCarry:0,almostCount:0,almostFriendCount:0,almostEject:0,overriddenFriends:0,reliaWrites:0,reliaBy:{},
          hedgeAgents:0,sureAgents:0,silentSus:0,presenceDeny:0,claimRecall:0,retractCount:0,avoidCount:0,reliaSpread:0,
          farSight:0,allyRevealed:0,friendShield:0,avoidSus:0,reportsUsed:0,reportDenied:0,nightMeetFull:0,
          reachImpossible:0,statementDamp:0,discussLines:0,vouchHeard:0,hypothesisAbstain:0,
          alienPileOns:0,alienFrameFollow:0,almostHeard:0,
          misIdWrites:0,misIdToAlien:0,misIdToHuman:0,misIdRealHuman:0,tasksByPoint:{}};
        const dt=Math.min(0.2,Math.max(0.05,opts.dt||0.1));
        const maxNights=opts.maxNights||15;
        const maxSteps=opts.maxSteps||Math.ceil(maxNights*NIGHT/dt)+6000;
        G.simDebug=!!opts.debug;
        let steps=0;
        while(!G.over&&G.night<=maxNights&&steps<maxSteps){
          if(G.simDebug)console.log('SIM step '+steps+' t='+(G.t||0).toFixed(2)+
            ' night='+G.night+' meet='+(G.meet?G.meet.kind+':'+G.meet.phase:'-'));
          if(G.meet){simResolveMeeting();steps++;continue;}
          update(dt);steps++;
          if(G.fx.length)G.fx.length=0;
          if(G.waves.length)G.waves.length=0;
          if(G.meet)simResolveMeeting();
        }
        const alive=G.agents.filter(a=>a.alive);
        const humans=alive.filter(a=>!a.alien).length;
        const aliens=alive.filter(a=>a.alien).length;
        const downed=G.agents.filter(a=>a.downed&&a.alive).length;
        /* 证言可信度的分化程度：局末所有 (观察者,对象) 上的极差。
           0 = 谁说话都一样值钱（改造前的状态）；越大说明「惯犯/金字招牌」真的分化出来了。 */
        {
          let lo=1,hi=0,cnt=0;
          for(const ag of G.agents){
            const r=(ag.mind&&ag.mind.reliability)||{};
            for(const k in r){const v=r[k];if(v<lo)lo=v;if(v>hi)hi=v;cnt++;}
          }
          G.simStats.reliaSpread=cnt?+(hi-lo).toFixed(3):0;
        }
        result={seed,winner:G.over?(G.overWin?'human':'alien'):'timeout',
          why:G.over?(G.overWhy||''):'timeout',nights:G.night,prog:G.prog,steps,
          humans,aliens,downed,meetings:G.simStats.meetings,knives:G.simStats.knives,
          shots:G.simStats.shots,sabotages:G.simStats.sabotages,
          exiles:G.simStats.exiles,humanExiles:G.simStats.humanExiles,
          alienExiles:G.simStats.alienExiles,
          searches:G.simStats.searches,loots:G.simStats.loots,
          bulletsLooted:G.simStats.bulletsLooted,medkitsLooted:G.simStats.medkitsLooted,
          qualsLooted:G.simStats.qualsLooted,
          humanLoots:G.simStats.humanLoots,alienLoots:G.simStats.alienLoots,
          humanShots:G.simStats.humanShots,alienShots:G.simStats.alienShots,
          fakeRepairs:G.simStats.fakeRepairs,fakeTasks:G.simStats.fakeTasks,
          fakeBreaker:G.simStats.fakeBreaker,
          fakeBreakerRolls:G.simStats.fakeBreakerRolls||0,
          fakeBreakerPlans:G.simStats.fakeBreakerPlans||0,
          busAccusals:G.simStats.busAccusals||0,
          /* 2026-11-07 第 2 批：协同诬陷 / 描述记错 / 异形幽灵破坏 的读数出口 */
          coFrames:G.simStats.coFrames||0,
          descErrors:G.simStats.descErrors||0,
          ghostSabotages:G.simStats.ghostSabotages||0,
          mateFollowVotes:G.simStats.mateFollowVotes||0,
          /* 2026-11-06 异形社交顺势：顺势踩人 / 构陷顺着场上靶子（只读公开指控） */
          alienPileOns:G.simStats.alienPileOns||0,
          alienFrameFollow:G.simStats.alienFrameFollow||0,
          rushKills:G.simStats.rushKills,
          terminatorGames:G.simStats.terminatorGames||0,terminatorArms:G.simStats.terminatorArms||0,
          orders:G.simStats.orders||0,orderObey:G.simStats.orderObey||0,
          orderRefuse:G.simStats.orderRefuse||0,endorses:G.simStats.endorses||0,
          credFollow:G.simStats.credFollow||0,realFixes:G.simStats.realFixes||0,
          realRevives:G.simStats.realRevives||0,credShieldVotes:G.simStats.credShieldVotes||0,
          abstains:G.simStats.abstains||0,
          streakCuts:G.simStats.streakCuts||0,lineDups:G.simStats.lineDups||0,
          mutualFrames:G.simStats.mutualFrames||0,
          alienTasks:G.simStats.alienTasks,
          revives:G.simStats.revives,alienLootTries:G.simStats.alienLootTries,
          alienPipes:G.simStats.alienPipes,alienPipePlans:G.simStats.alienPipePlans,
          /* 2026-10-31 新增统计：医疗无人机救治 / 医疗包施救 / 幽灵任务 / 幽灵修故障 /
             人类辩护 / 异形质疑快速报案者 */
          medbotRevives:G.simStats.medbotRevives,medkitRevives:G.simStats.medkitRevives,
          ghostTasks:G.simStats.ghostTasks,ghostFixes:G.simStats.ghostFixes,
          humanDefends:G.simStats.humanDefends,reportDoubts:G.simStats.reportDoubts,
          sabHits:G.simStats.sabHits,sabFixed:G.simStats.sabFixed,
          sabFixSec:G.simStats.sabFixed?+(G.simStats.sabFixSecSum/G.simStats.sabFixed).toFixed(1):0,
          sabFixedByGhost:G.simStats.sabFixedByGhost,
          /* 2026-11-01 推理质量遥测：拆谎误判 / 确证触发 / 拘留证据 */
          contradictions:G.simStats.contradictions,falseContradictions:G.simStats.falseContradictions,
          contradictionOld:G.simStats.contradictionOld,
          knownBy:Object.assign({},G.simStats.knownBy),
          knownWrites:G.simStats.knownWrites,knownWritesAlien:G.simStats.knownWritesAlien||0,
          humanStalks:G.simStats.humanStalks||0,voteToMate:G.simStats.voteToMate||0,
          sabConfirm:G.simStats.sabConfirm||0,sabNoConfirm:G.simStats.sabNoConfirm||0,
          knownWritesHuman:G.simStats.knownWritesHuman||0,
          knownVotes:G.simStats.knownVotes,knownVotesAlien:G.simStats.knownVotesAlien||0,
          knownVotesHuman:G.simStats.knownVotesHuman||0,
          ejectByKnown:G.simStats.ejectByKnown,
          ejectByKnownAlien:G.simStats.ejectByKnownAlien||0,
          ejectByKnownHuman:G.simStats.ejectByKnownHuman||0,
          almostAlien:G.simStats.almostAlien||0,almostHuman:G.simStats.almostHuman||0,
          almostEjectAlien:G.simStats.almostEjectAlien||0,
          almostEjectHuman:G.simStats.almostEjectHuman||0,
          /* 2026-11-06：靠"传闻补种类"才成立的准-确证次数（本批真正改动的部分） */
          almostHeard:G.simStats.almostHeard||0,
          /* 2026-11-07 目击认错人：认错次数 / 认到谁头上 / 真凶本来是不是人类 */
          misIdWrites:G.simStats.misIdWrites||0,misIdToAlien:G.simStats.misIdToAlien||0,
          misIdToHuman:G.simStats.misIdToHuman||0,misIdRealHuman:G.simStats.misIdRealHuman||0,
          actionMisWrites:G.simStats.actionMisWrites||0,
          detainWitness:G.simStats.detainWitness,
          detainEvictions:G.simStats.detainEvictions,
          /* 2026-11-01 推理引擎规范化（跨夜痕迹 / 准-确证 / 可信度 / 熵沉默 / 在场反驳） */
          susCarry:G.simStats.susCarry,almostCount:G.simStats.almostCount,
          almostFriendCount:G.simStats.almostFriendCount,almostEject:G.simStats.almostEject,
          almostVotes:G.simStats.almostVotes,
          overriddenFriends:G.simStats.overriddenFriends,
          reliaWrites:G.simStats.reliaWrites,reliaSpread:G.simStats.reliaSpread,
          hedgeAgents:G.simStats.hedgeAgents,sureAgents:G.simStats.sureAgents,
          silentSus:G.simStats.silentSus,presenceDeny:G.simStats.presenceDeny,
          claimRecall:G.simStats.claimRecall,retractCount:G.simStats.retractCount,
          avoidCount:G.simStats.avoidCount,
          farSight:G.simStats.farSight,allyRevealed:G.simStats.allyRevealed,
          friendShield:G.simStats.friendShield,avoidSus:G.simStats.avoidSus,
          reportsUsed:G.simStats.reportsUsed,nightMeetFull:G.simStats.nightMeetFull,
          /* 2026-11-05 会议中改票：sim 里也要能读到，否则报表恒 0 会误判成机制没生效 */
          earlyVotes:G.simStats.earlyVotes,voteChanges:G.simStats.voteChanges,
          earlyKept:G.simStats.earlyKept,
          reachImpossible:G.simStats.reachImpossible,statementDamp:G.simStats.statementDamp,
          discussLines:G.simStats.discussLines,vouchHeard:G.simStats.vouchHeard,
          hypothesisAbstain:G.simStats.hypothesisAbstain,
          /* 2026-11-20：任务中断（人类听见脚步 / 异形伪装收手）与空发言兜底计数 */
          taskAborts:G.simStats.taskAborts||0,fakeAborts:G.simStats.fakeAborts||0,emptySay:G.emptySayN||0,
          stanceBlocks:G.simStats.stanceBlocks||0,stanceViolations:G.simStats.stanceViolations||0, /* 态度互斥自检：违例应恒 0 */
          /* 2026-11-08 第 3 批：先发制人 / 注意力上限 / 证词矛盾扣可信度
             （计数器挂在 G 上，真实对局与模拟局共用同一份口径） */
          firstAccuses:G.firstAccuseN||0,
          openingHeard:G.openingHeardN||0,
          /* 2026-11-20：本局人类 / 异形各自"带靶子开口"的人次（会议累加）。
             只读统计，用来验证人类指控欲望是否被压得太低。 */
          accuseHuman:G.accuseHumanN||0,
          accuseAlien:G.accuseAlienN||0,
          kindByFaction:G.kindByFaction||{},
          /* 2026-11-08 发言配额：被压掉的异形台词条数（只统计，不改判据） */
          alienMuted:G.alienMutedN||0,
          speechAlien:(G.speechByFaction&&G.speechByFaction.alien)||0,
          speechHuman:(G.speechByFaction&&G.speechByFaction.human)||0,
          heardDropped:G.heardDroppedN||0,
          heardOverflow:G.heardOverflowN||0,
          caughtLies:G.caughtLieN||0,
          tasksByPoint:Object.assign({},G.simStats.tasksByPoint)};
      } finally {
        Math.random=oldRandom; SIM_RUN=oldSim;
        if(G){G.simMode=false;G.simDebug=false;G.paused=true;}
      }
      return result;
    }
    global.SKV3._t={
      G:()=>G,
      newGame:()=>newGame(),
      /* 门禁探针：强制下一局的玩家席位与名单，返回席位/名字/异形分布。
         只在 ?test 下有意义；普通对局不要调用。 */
      nextGame:(o)=>{
        o=o||{};
        SEAT_FORCE=(o.seat==null?null:Math.max(0,Math.min(NAMES.length-1,o.seat|0)));
        ROSTER_FORCE=o.roster||null;
        newGame();
        return {me:G.me.i,names:G.agents.map(a=>a.name),
          aliens:G.agents.filter(a=>a.alien).map(a=>a.i)};
      },
      inv:()=>{const r=runInvariants('api');return r?{checks:r.checks,fails:r.fails,all:G.inv.fails}:null;},
      checkWin:()=>checkWin(),
      winPts:()=>WIN_PTS,
      /* 语料渲染体检（2026-11-03）：把 SKLines 每一条**真的走一遍 fillTpl**，
         抓三类只有接线后才会暴露的事故：花括号没展开（槽名写错）、槽位空成"This"式废句、
         以及舱室退化成「未知位置」。门禁据此断言，而不是只数行数。 */
      lineSmoke:()=>{
        const out={rows:0,leak:[],empty:[],unknown:[],sample:[]};
        const ctx={t:'07 极夜',r:'仓库',r2:'引擎室',u:'03 北极',k:'电路维修',
          when:'刚才',prev:'上一轮',why:'我看见他钻进管道'};
        const who=G.me||G.agents[1];
        for(const cat in SKLines.POOLS){
          for(const tone in SKLines.POOLS[cat]){
            for(const tpl of SKLines.POOLS[cat][tone]){
              out.rows++;
              const s=fillTpl(who,tpl,ctx);
              if(/[{}]/.test(s))out.leak.push(cat+'/'+tone+': '+s);
              if(/未知位置/.test(s))out.unknown.push(cat+'/'+tone+': '+s);
              if(!s||s.replace(/[^一-龥a-zA-Z0-9]/g,'').length<3)
                out.empty.push(cat+'/'+tone+': 「'+tpl+'」→「'+s+'」');
              if(out.sample.length<3&&tone==='hot')out.sample.push(cat+' → '+s);
            }
          }
        }
        for(const kind in SKLines.WHY){
          for(const tpl of SKLines.WHY[kind]){
            out.rows++;
            const s=fillTpl(who,tpl,ctx);
            if(/[{}]/.test(s))out.leak.push('WHY/'+kind+': '+s);
          }
        }
        return out;
      },
      report:()=>{tryReport();return !!G.meet;},
      medbotR:()=>MEDBOT_R,
      medbotHealTime:()=>MEDBOT_HEAL_TIME,
      medbotTouchR:()=>MEDBOT_TOUCH_R,
      medbotHome:()=>medbotHome(),
      stats:()=>Object.assign({},(G&&G.stats)||{}),
      bodyReported:i=>!!G.agents[i]&&bodyReported(G.agents[i]),
      kill:(i,c)=>{const a=G.agents[i];if(!a)return false;return die(a,c||'knife',null);},
      knife:(k,v)=>knife(G.agents[k],G.agents[v]),
      attack:()=>{attack();return {knife:G.me.knife,msg:G.msg};},
      /* 调试钩子：直接执行一次出刀，**不受开夜封锁限制**（门禁用它验证刀击链路） */
      stabRaw:()=>{stab();return {knife:G.me.knife,msg:G.msg};},
      /* 门禁用：一夜的长度（秒）。夜长改过好几次，夹具不要写死数字。 */
      nightLen:()=>NIGHT,
      /* 门禁用：模拟"点地面"（世界坐标），返回走不走得通 */
      badClick:(x,y)=>clickAt(x,y),
      /* 门禁用：直接走"天亮"流程（会开白天会议并把人刷新到会议室） */
      dawn:()=>{dawn();return {meet:!!G.meet,kind:G.meet&&G.meet.kind};},
      /* 门禁用：临时解除「开夜 5 秒禁刀」（只影响这一局） */
      noKnifeLock:(v)=>{G._noKnifeLock=v!==false;return !!G._noKnifeLock;},
      shoot:()=>shoot(),
      fireBot:kind=>fireShotBot(G.me,kind),
      tp:(i,x,y)=>{const a=G.agents[i];if(!a)return null;a.path=null;a.moving=false;a.x=x;a.y=y;
        if(!a.alive){a.bodyX=x;a.bodyY=y;a.bodyGone=false;a.deathX=x;a.deathY=y;}
        return[a.x,a.y];},
      setDev:v=>{G.dev=!!v;syncDevUi();},
      dev:()=>!!G.dev,
      bodyOf:i=>bodyPos(G.agents[i]),
      dragOf:i=>i==null?G.drag:(G.agents[i]?G.agents[i].drag:null),
      dragStart:(i,v)=>startDrag(G.agents[i],G.agents[v],true),
      /* 门禁用（2026-11-18）：玩家搜尸的**唯一入口**，返回是否真的开始读条。
         R20.5 要求"尸体被拖动时不可搜查"，这条必须能被断言到，不能只靠肉眼。 */
      searchBodyTry:()=>{searchBody();return {doing:+(G.me.doing||0).toFixed(2),
        do:G.me._doing,msg:G.msg};},
      dragRelease:i=>releaseDragBy(G.agents[i],true),
      hideSpot:rid=>hideSpotFor(rid),
      hideRoom:rid=>hideRoomFor(rid),
      medDrop:()=>medDropSpot(),
      secWouldSee:(x,y)=>secbotWouldSee(x,y),
      witnessesAt:(i,x,y,rad,except)=>{const a=G.agents[i];
        if(!a)return [];
        return watchersAt(a,x,y,rad==null?6:rad,except==null?null:G.agents[except]).map(w=>w.i);},
      gfx:()=>Object.assign({},G.gfx),
      newNight:()=>{startNight(true);return {night:G.night,t:G.t};},
      planReport:(i,body,delay,direct)=>{const a=G.agents[i];if(!a)return null;
        const v=body==null?a._killBody:body;
        if(v==null||!G.agents[v])return null;
        a._reportPlan={body:v,wait:(delay==null?0:delay),spot:null,direct:!!direct};
        a._reportT=0;a._reportBody=null;a._reportGo=null;
        return {body:v,wait:a._reportPlan.wait,direct:!!direct};},
      reportPlan:i=>{const a=G.agents[i];
        return a&&a._reportPlan?{body:a._reportPlan.body,wait:+a._reportPlan.wait.toFixed(1),
          direct:!!a._reportPlan.direct,
          spot:a._reportPlan.spot?[+a._reportPlan.spot[0].toFixed(1),+a._reportPlan.spot[1].toFixed(1)]:null}:null;},
      bodyItems:i=>{const a=G.agents[i];if(!a)return null;
        return {bullet:a.bullet|0,medkit:a.medkit|0,qual:a.qual|0,searched:!!a.searched};},
      /* 门禁隔离用：把某个 AI 的子状态（拖尸/藏尸/管道规划/断电响应）清干净 */
      resetAiState:i=>{const a=G.agents[i];if(!a)return null;
        a.drag=null;a.draggedBy=null;a.redT=0;a.rushT=0;a.stunT=0;a._dragSnd=0;a._dragAiT=0;
        a._dragAway=false;a._dragMedD0=0;a._dragAwaySeen={};
        a._hideSpot=null;a._hideRoom=null;a._hideCD=0;a._hides=0;
        a._pipePlan=null;a._pipeSeeks=0;a._secAvoidT=0;a._lightGo=false;a._botCD=0;
        a._killBody=null;a._killAt=0;a._killDecided=true;a._reportPlan=null;
        a._avoid={};a._fleeT=0;a._fleeFrom=null;a._pathCD=0;a._alienTaskN=0;a._stallBias=0.8+Math.random()*0.4;
        a._fakeKind=null;a._alienTaskTotal=0;a._supportGoal=null;a._lootMem={};
        /* 伪装：门禁要用"干净的一只异形"单独验证演出链路，冷却与抑制位一并归零 */
        a._fakeCD=0;a._lastFake=null;a._noFake=false;
        a._realFixN=0;a._realReviveN=0;
        a.mates={};
        a._look=null;a._fixGo=null;a.path=null;a.doing=0;a._doing=null;a.target=null;a._tgtPos=null;a._stalkPos=null;a._plan=null;a._planCD=0;
        return a.i;},
      /* 伪装抑制位（2026-11-03）：旧版门禁靠"把 _fakeN 设成本夜"来排除伪装分支，
         每夜硬上限取消后那个写法失效，改用显式开关。 */
      noFake:(i,on)=>{const a=G.agents[i];if(!a)return null;a._noFake=!!on;return a._noFake;},
      /* 认知层是懒初始化的，门禁要单测"服从/背书"这类依赖 mind 的分支时先确保它存在 */
      ensureMind:i=>{const a=G.agents[i];if(!a)return false;if(!a.mind)mindReset(a);return !!a.mind;},
      /* 伪装链路探针：只读地把**全部候选**重算一遍（观众 / 风险 / 收益 / LENS 的 lr），
         供门禁做方向断言（怀疑我的观众 > 路人的观众、红身时风险更高、有刀也照样能演）。
         返回的 kind/sc/risk 是分最高的那个候选。
         门禁里把 Math.random 钉成 0，站桩时长就固定在区间下限，分数可复现。 */
      /* ⚠ 2026-11-18：第二参数已无意义（观众不再按格数截断，只看视野 R5.3）。
         保留形参只为 `_t.disguise(i)` 这个门禁探针的签名不动（红线 5）。 */
      roomOut:()=>Object.assign({},G.roomOut||{}),
      gameMode:()=>GAME_MODE,
      setMode:m=>{GAME_MODE=(m==='trio')?'trio':'classic';return GAME_MODE;},
      fixNow:i=>{const a=G.agents[i];if(a){const d=(G.dmg||[]).find(x=>x.room&&G.roomOut&&G.roomOut[x.room]>0);if(d){a._fix=d;finishFix(a);}}},
      tickOut:dt=>roomOutTick(dt==null?0.1:dt),
      followSense:dt=>followSenseTick(dt==null?0.1:dt),
      tickDoors:dt=>doorTick(dt==null?0.1:dt),
      litOf:rid=>!!(G.lit&&G.lit[rid]),
      disguise:(i,rad)=>{const a=G.agents[i];if(!a)return null;
        const aud=alienAudienceInfo(a);
        let best=null;const optList=[];
        for(const spot of disguiseOptions(a)){
          const risk=SKSanity.disguiseRisk(disguiseRiskParts(a,aud,spot));
          const sc=SKSanity.disguiseScore({audience:aud.weight,duration:spot.dur,
            risk:risk,valueMul:spot.valueMul});
          optList.push({kind:spot.kind,room:spot.room,risk:+risk.toFixed(3),sc:+sc.toFixed(3),
            lr:+((SKSanity.LENS.lr(spot.credKey)||1)).toFixed(2),dist:+spot.dist.toFixed(2)});
          if(!best||sc>best.sc)best={kind:spot.kind,room:spot.room,risk:risk,sc:sc,
            dist:spot.dist,lr:(SKSanity.LENS.lr(spot.credKey)||1)};
        }
        return {aud:aud.n,weight:+aud.weight.toFixed(3),idle:aud.idle,susAud:aud.sus,
          infAud:aud.inf,kind:best?best.kind:null,room:best?best.room:null,
          dist:best?+best.dist.toFixed(2):null,lr:best?+best.lr.toFixed(2):null,
          risk:best?+best.risk.toFixed(3):0,sc:best?+best.sc.toFixed(3):0,
          opts:optList,minScore:SKSanity.DISGUISE.minScore,
          cd:+(a._fakeCD||0).toFixed(2),noFake:!!a._noFake,
          plan:a._plan?a._plan.id:null,doing:a._doing};},
      clearDrags:()=>{releaseAllDrags(true);return G.drag;},
      inspect:()=>G.inspect?G.inspect.agent.name:null,
      openBody:i=>openBodyCard(G.agents[i]),
      /* T1 探针：必须走真实关闭路径（closeBodyCard）才会触发相位补偿 */
      closeBody:()=>closeBodyCard(),
      /* T8 探针：直接播一句会议发言，用于验证"点名玩家"的行高亮 */
      sayLine:(who,text,kind)=>say(who,text,kind),
      openMeeting:(kind,r,v)=>openMeeting(kind||'night',
        r==null?G.me:G.agents[r],
        v==null?(G.agents.find(a=>bodyPos(a))||null):G.agents[v]),
      closeVote:()=>closeVote(),
      finishMeeting:()=>finishMeeting(),
      aiTick:(i,steps,dt)=>{const a=G.agents[i];if(!a)return null;
        for(let n=0;n<(steps||1);n++){doorTick(dt||0.05);aiHuman(a,dt||0.05);}
        return {tIdx:a.tIdx,doing:a.doing,do:a._doing,rest:a._rest,delay:a._delay,
          bullet:a.bullet,qual:a.qual,qualPending:a.qualPending||0,medkit:a.medkit,
          drag:a.drag,lightGo:!!a._lightGo};},
      aiTickAlien:(i,steps,dt)=>{const a=G.agents[i];if(!a)return null;
        for(let n=0;n<(steps||1);n++){doorTick(dt||0.05);aiAlien(a,dt||0.05);}
        return {doing:a.doing,do:a._doing,sab:a.sabUsed,x:a.x,y:a.y,
          bullet:a.bullet,knife:a.knife,drag:a.drag,hides:a._hides||0,
          secAvoid:a._secAvoidT||0,pipeSeeks:a._pipeSeeks||0};},
      aiGhostTick:(i,steps,dt)=>{const a=G.agents[i];if(!a)return null;
        for(let n=0;n<(steps||1);n++){doorTick(dt||0.05);aiGhost(a,dt||0.05);}
        return {doing:a.doing,do:a._doing,ghostPts:a.ghostPts||0,tIdx:a.tIdx};},
      aiInfo:i=>{const a=G.agents[i];if(!a)return null;
        return {tIdx:a.tIdx,doing:a.doing,do:a._doing,rest:a._rest,delay:a._delay,
          room:a.nRoom,task:a.nTask,seen:a.nSeen,accuse:a.accuse,lie:a._lie};},
      taskSpot:i=>{const a=G.agents[i];if(!a)return null;
        const p=M.points[a.tasks[a.tIdx]];if(!p)return null;
        const f=nearestFree(p.x,p.y);
        return {x:f[0],y:f[1],label:p.label,dur:p.dur};},
      startVote:()=>startVote(),
      chat:t=>{playerTalk(t);return (G.meet&&G.meet.lines||[]).length;},
      /* 门禁用（2026-11-18）：以某个席位的名义说一句话，返回是否真的进了事件流。
         用来断言「濒死 / 被拘留 / 已死的人不能发言」这道总闸（say 内部统一挡）。 */
      sayAs:(i,text)=>{const a=G.agents[i];if(!a)return false;
        const n0=(G.events||[]).length;
        say(a.name,text,true);
        return (G.events||[]).length>n0;},
      /* 门禁用（2026-11-18）：直接跑一次背书通道，返回真正排期出去的条数。
         用来断言"已指控某人后不再替他背书"（赞成/反对互斥）。 */
      endorseProbe:cands=>{let n=0;pushEndorse(fn=>{fn();n++;},cands||[]);return n;},
      meetLines:()=>G.meet?(G.meet.lines||[]):[],
      roomNames:()=>M.rooms.map(r=>r.name),
      rooms:()=>M.rooms.map(r=>{
        const c=nearestFree(r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2);
        return {id:r.id,name:r.name,x:c[0],y:c[1],area:r.area,cls:r.cls,doors:r.doors.map(d=>d.slice())};
      }),
      hideRoomFor:(rid,x,y)=>hideRoomFor(rid,x,y),
      points:()=>M.points.map(p=>{
        const f=nearestFree(p.x,p.y);
        return {x:p.x,y:p.y,room:p.room,label:p.label,kind:p.kind,
          dur:p.dur,
          d:Math.hypot(f[0]-p.x,f[1]-p.y),free:free(p.x,p.y)};
      }),
      meetCtx:()=>G.meet?{victim:G.meet.ctx.victimInfo,quick:G.meet.ctx.quick||null,
        claims:(G.meet.ctx.claims||[]).map(c=>({who:c.a.name,room:c.room})),
        /* 对质链路（2026-11-03）：谁质疑了谁、什么类型、针对哪个舱室。
           门禁靠它做**结构化**断言，不再拿台词字面去猜"有没有人对质"。 */
        challenge:G.meet.ctx.challenge?{...G.meet.ctx.challenge}:null,
        playerClaims:(G.meet.ctx.playerClaims||[]).map(c=>({target:c.target,kind:c.kind,room:c.room})),
        playerSupport:G.meet.ctx.playerSupport,
        frames:(G.meet.ctx.frames||[]).map(f=>({by:f.by,target:f.target,kind:f.kind,
          room:f.room,ownRoom:f.ownRoom,text:f.text,reaffirm:f.reaffirm||null,
          response:f.response||null,ally:f.ally==null?null:f.ally,allyText:f.allyText||null,
          co:(f.co||[]).slice(),
          caught:f.caught?{i:f.caught.i,text:f.caught.text,age:f.caught.age}:null})),
        aiCands:(G.meet.ctx.aiCands||[]).slice(),
        playerSays:(G.meet.ctx.playerSays||[]).map(s=>s.slots),
        playerAccuse:G.meet.ctx.playerAccuse,playerVote:G.meet.ctx.playerVote}:null,
      simGame:opts=>simGame(opts),
      parseSpeech:t=>parseSpeech(t),
      tplText:(kind,target,room,when)=>meetTemplateText(kind,target==null?null:G.agents[target],room,when),
      tplKinds:()=>MEET_TPL_KINDS.slice(),
      chatterPlan:()=>G.meet&&G.meet.plan?Object.assign({},G.meet.plan):null,
      /* 会议中改票（2026-11-05）：门禁只做结构化断言，不猜台词 */
      earlyVotes:()=>G.meet?(G.meet.earlyVotes||0):0,
      voteOf:i=>G.meet&&G.meet.votes?G.meet.votes[i]:null,
      voteMeta:()=>G.meet&&G.meet.voteMeta?JSON.parse(JSON.stringify(G.meet.voteMeta)):null,
      voteStory:()=>G.meet&&G.meet.voteStory?G.meet.voteStory.slice():[],
      testimonyLeft:()=>G.meet&&G.meet.ctx&&G.meet.ctx.testimony?
        G.meet.ctx.testimony.filter(x=>!x.said).length:0,
      deliverTestimony:id=>deliverTestimony(G.meet,id==null?null:id),
      leanOf:id=>{const a=G.agents[id];return a?voteLean(a):null;},
      /* accuseLineOf 在下面「发言系统」段有唯一一份定义；
         这里原来重复写了一遍同名键（对象字面量后写覆盖先写 = 死代码），已删。 */
      notice:(i,x,y,rad,kind,victim)=>noticeAction(G.agents[i],x,y,rad,kind,
        victim==null?null:G.agents[victim]),
      /* 正经行为广播的探针（2026-11-21）：门禁/调试直接驱动"做任务被看见"，
         不需要真跑一段任务计时。 */
      credBroadcast:(i,kind,x,y)=>credBroadcast(G.agents[i],kind,x,y),
      aiHear:(kind,x,y,rad,actor,victim)=>aiHear(kind,x,y,rad,{actor:actor==null?null:G.agents[actor],victim:victim==null?null:G.agents[victim]}),
      botShot:(i,kind)=>fireShotBot(G.agents[i],kind),
      /* 时间线拆谎（2026-11-01）：门禁直接调这两个核对量词，
         不需要绕会议；detain 是保安拘留的唯一目击入口。 */
      checkAlibi:(w,subj,claim,t0,t1,tRef)=>checkAlibi(w==null?null:G.agents[w],subj,claim,t0,t1,tRef),
      /* 推理引擎规范化（2026-11-01）：跨夜嫌疑 / 证言可信度 / 准-确证 / 熵 */
      susOf:(w,i,forNight)=>susOf(G.agents[w],i,forNight),
      /* 感知入口探针（2026-11-05 · 一组读心清零）：只读自己的记忆 / 世界状态 / 公开事件。
         返回 {score, conf, whyKind, cues}；cues 里每条都带 alt（同一线索的另一种解释）。 */
      envEstimate:(w,i)=>envEstimate(G.agents[w],i),
      audSusEstimate:(w,other)=>audSusEstimate(G.agents[w],G.agents[other]),
      /* 注意力三态：A 批（2026-11-05）所有「看见 X」的前置条件 */
      attention:w=>attention(G.agents[w]),
      pubAccusers:i=>pubAccusers(i).slice(),
      publicHeat:i=>publicHeat(i),
      reliaOf:(w,i)=>reliaOf(G.agents[w],i),
      identityPrior:i=>identityPrior(G.agents[i]),
      identityAxis:(i,t)=>identityAxis(G.agents[i],G.agents[t]),
      hostileProb:(i,t)=>hostileProb(G.agents[i],G.agents[t]),
      trustProb:(i,t)=>trustProb(G.agents[i],G.agents[t]),
      /* 2026-11-18 新增（只增不改，红线 5）：统一轴负端的可读出口。
         beliefOf = 嫌疑与"立场轴"取较强的一条，人类开枪/点名/投票兜底读的就是它；
         axisThreat = 其中只由 cred 负端贡献的那一半，门禁用它断言"带节奏确实进了敌对读数"。
         ⚠ 第二参数是**下标**不是 agent（与 susOf / credOf 同口径，别学 identityAxis 那对对象签名）。 */
      beliefOf:(i,t,night)=>beliefOf(G.agents[i],t,!!night),
      axisThreat:(i,t)=>axisThreat(G.agents[i],t),
      hostileWeight:(i,t)=>hostileWeight(G.agents[i],G.agents[t]),
      targetMul:(i,t)=>targetDistMul(hostileProb(G.agents[i],G.agents[t])),
      almostOf:i=>{const a=G.agents[i];return a&&a.mind?
        JSON.parse(JSON.stringify(a.mind.almost||{foe:{},friend:{}})):null;},
      evalAlmost:(w,i)=>{evalAlmost(G.agents[w],i==null?w:i);return true;},
      entropyOf:i=>{const a=G.agents[i];return a&&a.mind?
        SKSanity.beliefEntropy(a.mind.sus,a.i):0;},
      healSus:(w,i,v)=>{const a=G.agents[w];if(!a||!a.mind)return null;
        a.mind.sus[i]=v;a.mind.susNight=a.mind.susNight||{};a.mind.susNight[i]=G.night;
        /* 一切分数化：夹具清嫌疑 → T 归零到 −v（其余旧账归零）。
           v 是 0~1 视图量纲，T 存储是 ±10 分 ⇒ ×scale 换算。 */
        if(!a.mind.T)a.mind.T={};
        a.mind.T[i]=(G.priorT!=null?G.priorT:SKSanity.AXIS.priorPool*(10/13))-v*SKSanity.AXIS.cap;
        return v;},
      /* 会议中改票的用例需要"会前就有的信念"：这是门禁的写入口，不参与正常流程 */
      seedBelief:(i,o)=>{
        const a=G.agents[i]; if(!a)return false;
        o=o||{};
        if(!a.mind)mindReset(a);
        /* 一切分数化：夹具注入嫌疑/确证都落到 T（sus 旧账仍写一份供证据链读取） */
        if(o.sus){a.mind.sus=a.mind.sus||{};
          const p0=G.priorT!=null?G.priorT:SKSanity.AXIS.priorPool*(10/13);
          for(const k in o.sus){a.mind.sus[k]=o.sus[k];
            if(Math.abs(a.mind.T?.[k]||0)<SKSanity.AXIS.certFloor)
              a.mind.T[k]=p0-o.sus[k]*SKSanity.AXIS.cap;}}
        if(o.suspect!==undefined)a.suspect=o.suspect;
        if(o.known){a.mind.known=a.mind.known||{};
          for(const k in o.known){a.mind.known[k]=o.known[k];trustCert(a,+k,true);}}
        return true;
      },
      claimHistOf:i=>{const a=G.agents[i];return a&&a.mind?(a.mind.claimHist||[]).slice():[];},
      /* 门禁用：让 accI 指控 tgtI，跑一次「人类辩护」决策，看会不会有人开口。
         用来钉住「人类辩护不看阵营」——异形被指控时人类也可能替它说话。 */
      defendTry:(accI,tgtI)=>{
        const acc=G.agents[accI], tgt=G.agents[tgtI];
        if(!acc||!tgt)return null;
        acc.accuse=tgt.i;
        /* 候选池与真实流程一致：**排除玩家席位**（旁观模式除外） */
        const r=decideHumanDefend(G.agents.filter(a=>a.alive&&!a.downed&&
          (a!==G.me||G.spectMode)));
        if(!r)return null;
        defenseNote(r.by,r.target);     /* 与真实流程一致：辩护要进 defenseLog + 软联盟计数 */
        return {by:r.by.i,target:r.target.i,tgtAlien:!!tgt.alien};
      },
      defenseLog:()=>{const m=G.meet;return m&&m.defenseLog?
        JSON.parse(JSON.stringify(m.defenseLog)):{};},
      alibiOf:i=>alibiOf(G.agents[i]),
      crimeWindow:(v)=>crimeWindow(v==null?null:G.agents[v]),
      claimWindow:(when)=>claimWindow(when),
      alibiTimeWord:(age)=>SKSanity.alibiTimeWord(age),
      witnessDetain:(i,x,y,rad)=>witnessDetain(G.agents[i],x,y,rad),
      tele:()=>Object.assign({},(G&&G.simStats)||{}),
      fx:()=>G.fx.map(f=>f.type),
      acts:()=>G.agents.map(a=>a.act&&a.act.kind).filter(Boolean),
      roomName:id=>roomNameById(id),
      roomIdAt:(x,y)=>roomIdAt(x,y),
      assets:()=>{const b=IMG['base'],r=rtImg('base'),st=SKAssets.stats();
        const sd=st.sourceDim.base||{w:b?b.naturalWidth:0,h:b?b.naturalHeight:0};
        return {base:ready(b),hull:ready(IMG['hull']),
          w:sd.w,h:sd.h,
          hw:IMG['hull']?IMG['hull'].naturalWidth:0,hh:IMG['hull']?IMG['hull'].naturalHeight:0,
          rtW:r?(r.naturalWidth||r.width||0):0,rtH:r?(r.naturalHeight||r.height||0):0,
          texLimit:st.texLimit,retries:st.retries,failed:st.failed,fallback:st.fallback};},
      sfx:()=>SND.debug(),
      playSfx:name=>{const f=SND[name];if(typeof f!=='function')return false;f(1);return true;},
      pause:()=>{togglePause();return {paused:!!G.paused,ui:!document.getElementById('pause').classList.contains('hide')};},
      paused:()=>!!G.paused,
      breaker:()=>{pullBreaker();return {state:G.lightState,corr:G.corrLit};},
      /* 门禁用：指定「谁」去操作电闸（拉闸断电 / 合闸复电共用 pullBreaker） */
      breakerBy:i=>{pullBreaker(i==null?null:G.agents[i]);
        return {state:G.lightState,corr:G.corrLit,pulls:G.breakerPulls||0};},
      breakerPos:()=>{const f=M.facility.find(q=>q.kind==='breaker');
        return f?[f.x,f.y]:null;},
      lights:()=>({state:G.lightState,corr:G.corrLit,lit:Object.assign({},G.lit)}),
      visible:(x,y)=>visibleAt(x,y),
      litZone:(x,y)=>litZoneAt(x,y),
      events:()=>(G.events||[]).map(e=>Object.assign({},e)),
      frames:()=>(G.frames||[]).length,
      replay:()=>replayData(),
      aiSee:(i,x,y,maxD)=>{const a=G.agents[i];return a?aiCanSee(a,x,y,maxD):false;},
      spectTo:(x,y)=>{if(!G.spect)return null;G.spect.x=x;G.spect.y=y;G.spect.path=null;
        G.spect.moving=false;return [x,y];},
      spect:()=>({mode:!!G.spectMode,x:G.spect?G.spect.x:null,y:G.spect?G.spect.y:null,
        moving:!!(G.spect&&G.spect.moving),fog:!!G.fogOn,agents:G.agents.length,
        ctrlAlien:!!(G.me&&G.me.alien)}),
      /* 设计者纯净模式只读探针（2026-11-09）：门禁靠它断言"世界冻结 + 人物不绘制 +
         26 任务点 / 8 管道口全开放"。crewDrawn 是**本帧**画了几个角色，设计者局恒 0。 */
      design:()=>({mode:!!G.designMode,fog:!!G.fogOn,cam:G.camMode,night:G.night,t:G.t,phase:!!G.phase,
        agents:G.agents.length,crewDrawn:G.gfx.crewDrawn,points:M.points.length,
        pipes:M.pipes.length,openPoints:G.designMode?M.points.length:G.me.tasks.slice(G.me.tIdx).length,
        prog:G.prog,meet:!!G.meet,over:!!G.over,
        interactions:collectInteractions(G.me).map(o=>o.id)}),
      cams:()=>({open:!!G.camView,cut:G.lightState===2,room:inCamRoom(G.me),
        near:!!nearMonitor(G.me),feeds:M.rooms.length}),
      openCams:()=>openCams(),
      closeCams:()=>{closeCams(true);return !G.camView;},
      pipe:()=>({open:!!G.pipePick,from:G.pipePick?G.pipePick.from:null,
        fromRoom:G.pipePick?roomNameById(M.pipes[G.pipePick.from].room):null,
        opts:G.pipePick?pipeOpts(M.pipes[G.pipePick.from]).map(o=>({i:o.i,room:o.q.room,name:roomNameById(o.q.room)})):[]}),
      openPipe:()=>openPipePick(),
      pickPipe:i=>pickPipe(i),
      closePipe:()=>{closePipePick(true);return !G.pipePick;},
      pipes:()=>M.pipes.map((q,i)=>({i,x:q.x,y:q.y,room:q.room,name:roomNameById(q.room)})),
      sabSpot:rid=>sabSpot(rid),
      dmg:()=>G.dmg.map(d=>({room:d.room,x:d.x,y:d.y,label:d.label,left:d.left,dur:d.dur,by:d.by,pt:d.pt})),
      dmgTick:(dt)=>{dmgTick(dt==null?0.2:dt);return G.dmg.length;},
      damageRoom:(i,rid)=>damageRoom(G.agents[i],rid),
      sabTick:()=>{sabTick();return G.dmg.length;},
      nearDmg:(i,maxD)=>nearDmg(G.agents[i],maxD),
      startFix:(i,room)=>{
        const a=G.agents[i];
        const d=room?G.dmg.find(q=>q.room===room):nearDmg(a,9);
        return startFix(a,d||G.dmg[0]);
      },
      fixing:()=>G.agents.filter(a=>a._doing==='fix').map(a=>({i:a.i,t:a.doing,room:a._fix?a._fix.room:null})),
      openSab:()=>openSabPick(),
      sabPick:()=>G.sabPick?{open:true,rooms:G.sabPick.rooms.slice()}:{open:false,rooms:[]},
      pickSab:rid=>pickSabRoom(rid),
      closeSab:()=>{closeSabPick(true);return !G.sabPick;},
      sabTarget:()=>G.sabTarget?{room:G.sabTarget.room,x:G.sabTarget.x,y:G.sabTarget.y,
        label:G.sabTarget.label}:null,
      setTarget:rid=>{G.sabTarget=sabSpot(rid);return G.sabTarget?G.sabTarget.room:null;},
      sabotage:()=>{sabotage();return {open:!!G.sabPick,target:G.sabTarget?G.sabTarget.room:null,
        wheel:!!G.wheel,n:G.wheel?G.wheel.items.length:0,msg:G.msg};},
      interact:()=>{
        interact();
        let auto=null,n=0;
        if(G.wheel){n=G.wheel.items.length;auto=G.wheel.items[0].id;pickWheel(0);}
        return {doing:G.me.doing,do:G.me._doing,wheel:auto!=null,pick:auto,n};
      },
      wheel:()=>G.wheel?{n:G.wheel.items.length,items:G.wheel.items.map(it=>({id:it.id,label:it.short,pill:it.pill}))}:null,
      openWheel:()=>openWheel(collectInteractions(G.me)),
      mgAllowed:action=>!!(global.SKMiniGame&&STAND_ACT[action]&&!NO_MG_ACT[action]),
      pickWheel:i=>{const ok=pickWheel(i);return {ok,doing:G.me.doing,do:G.me._doing,wheel:!!G.wheel};},
      closeWheel:()=>{closeWheel(true);return !G.wheel;},
      supplies:()=>supplyPoints().map(q=>({kind:q.kind,item:q.item,x:q.x,y:q.y,label:q.label})),
      coverAudit:()=>coverAudit(),
      botLabel:kind=>{const f=M.facility.find(q=>q.kind===kind);
        return f?botLabelText(f,kind==='secbot'?!!G.secbotDead:!!G.medbotDead):null;},
      robots:()=>({
        sec:{used:!!G.secbotUsed,uses:G.secbotUses||0,left:SEC_USES_MAX-(G.secbotUses||0),dead:!!G.secbotDead,t:G.secbotT||0,hp:botHp('secbot'),range:SEC_RANGE,arc:SEC_ARC},
        med:{used:!!G.medbotUsed,dead:!!G.medbotDead,t:G.medbotT||0,cd:G.medbotCD||0,
          left:G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft,hp:botHp('medbot'),
          heal:MEDBOT_HEAL_TIME,cooldown:MEDBOT_COOLDOWN,touch:MEDBOT_TOUCH_R,target:G.medbotTarget==null?null:G.medbotTarget,
          home:medbotHome()}}),
      bots:()=>{
        const out={};
        for(const k of ['medbot','secbot']){
          const b=G.bots&&G.bots[k];
          const f=M.facility.find(q=>q.kind===k);
          out[k]=b?{x:b.x,y:b.y,wp:b.wp,face:b.face,ang:b.ang,moving:!!b.moving,
            healing:!!b.healing,home:b.home?[b.home[0],b.home[1]]:null,
            patrol:f&&f.patrol?f.patrol:[]}:null;
        }
        return out;
      },
      setBot:(kind,x,y,ang)=>{
        const b=G.bots&&G.bots[kind]; if(!b)return null;
        const p=nearestFree(x,y);
        b.x=p[0];b.y=p[1];b.moving=false;
        if(Number.isFinite(ang)){b.ang=ang;b.face=Math.cos(ang)<0?-1:1;}
        return[p[0],p[1]];
      },
      jail:()=>secJail(),
      botTick:(dt)=>{botTick(dt==null?0.2:dt);return {sec:G.secbotUsed,secUses:G.secbotUses||0,med:G.medbotUsed,
        medLeft:G.medbotLeft==null?MEDBOT_CHARGES:G.medbotLeft,
        detained:G.agents.filter(a=>a.detained&&a.alive).map(a=>({i:a.i,t:a.detainedT}))};},
      detained:()=>G.agents.filter(a=>a.detained&&a.alive).map(a=>({i:a.i,name:a.name,t:a.detainedT})),
      waves:()=>G.waves.map(w=>({kind:w.kind,x:w.x,y:w.y,life:w.t,dur:w.dur,str:w.str})),
      hear:(x,y,kind,str)=>{hear(x,y,kind,str);return G.waves.length;},
      sfxLog:()=>SND.log(),
      sfxClear:()=>SND.clearLog(),
      soundR:()=>Object.assign({},SKSanity.SOUND),
      taskDurs:()=>M.points.map(p=>({kind:p.kind,dur:p.dur})),
      lamps:()=>M.corridors.map(c=>corridorLampPos(c).length),
      tags:()=>G.agents.map(a=>tagName(a)),
      taskPlan:()=>G.agents.map(a=>a.tasks.map(ti=>({kind:M.points[ti].kind,room:M.points[ti].room,label:M.points[ti].label}))),
      finishDoing:i=>{finishDoing(G.agents[i]);return {msg:G.msg,prog:G.prog,tIdx:G.agents[i].tIdx};},
      aiScan:(i,dt)=>{const a=G.agents[i];aiScanBodies(a,dt);
        /* 主循环里"扫描 + 贴到报告距离"是连着跑的（aiScanBodies 只登记意图，
           迈步在 aiReportApproach）。探针只调前者的话，AI 永远走不到 2.4 格内，
           报告类夹具就会全部超时 —— 所以这里补上同一帧的迈步。 */
        aiReportApproach(a,dt);
        return {t:a._reportT,body:a._reportBody?a._reportBody.i:null,
          go:a._reportGo==null?null:a._reportGo,meet:!!G.meet};},
      astar:(sx,sy,tx,ty)=>astar(sx,sy,tx,ty),
      free:(x,y)=>free(x,y),
      stepTo:(x,y)=>{G.me.path=[[x,y]];stepMove(G.me,5,20);return [G.me.x,G.me.y];},
      fog:()=>!!G.fogOn,
      pos:()=>[G.me.x,G.me.y],
      speed:()=>MOVE_SPEED,
      dragSpeed:()=>DRAG_SPEED,
      /* 击杀加速（2026-11-03）：speedOf 读某个席位的**实际**速度（拖尸 > 加速 > 基础）。
         rush/setRush 用来做解耦断言 —— 红身与加速各自归零，谁也不许从对方推导。 */
      speedOf:i=>{const a=G.agents[i];return a?+moveSpeed(a).toFixed(3):null;},
      rushCfg:()=>Object.assign({},SKSanity.RUSH),
      redBodyCfg:()=>Object.assign({},SKSanity.RED_BODY),
      voteThreshold:()=>voteThreshold(),
      lensCalls:()=>SKSanity.LENS._calls||0,
      lensRank:keys=>SKSanity.LENS.rankedLr(keys),
      lensOrder:keys=>SKSanity.LENS.order(keys),
      alibiReach:(d,dt,v)=>SKSanity.alibiReach(d,dt,v),
      counterfactualReach:(a,b,dt)=>counterfactualReach(a,b,dt),
      roomCenter:id=>{const r=M.rooms.find(q=>q.id===id);return r&&r.rect?
        [r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2]:null;},
      topSusOf:(i,min)=>{const a=G.agents[i];return a?topSus(a,min):null;},
      hypsOf:i=>{const a=G.agents[i];return a?hypotheses(a,3):null;},
      hypSpreadOf:i=>{const a=G.agents[i];return a?hypothesisSpread(a):null;},
      refreshHyps:i=>{const a=G.agents[i];return a?SKT2AI.refreshHyps(a):null;},
      voteLeanOf:i=>{const a=G.agents[i];return a?voteLean(a):null;},
      simDiscuss:()=>{const m=G.meet;if(!m)return null;
        return {lines:(m.lines||[]).length,vouches:(m.ctx&&m.ctx.vouches||[]).length,
          talkN:G.agents.map(a=>a.talkN||0)};},
      attentionOf:i=>attention(G.agents[i]),
      setSimNoDiscuss:v=>{SIM_NO_DISCUSS=!!v;return SIM_NO_DISCUSS;},
      /* 社交顺势的 A/B 开关（2026-11-06）：只改本次运行的 SKSanity.SOCIAL，
         不写回磁盘真源。pile=0 即完全回到"各投各的"旧行为，用于归因。 */
      /* 传闻补种类的 A/B 开关（2026-11-06）：0 = 回到"传闻一律不算证据"。 */
      /* 目击认错的 A/B 开关（2026-11-07）：0 = 回到「目击 100% 准」。 */
      setMisId:p=>{const v=Math.max(0,Math.min(1,+p));SKSanity.MISID.base=v;SKSanity.MISID.perExtra=0;return v;},
      misIdCfg:()=>Object.assign({},SKSanity.MISID),
      /* 2026-11-20：人类自动开枪门槛系数（A/B 用）。默认 0.8 = 既有口径；
         只允许 0.1~2，避免 A/B 时误传 0 把人类变成不开枪。 */
      setShootK:p=>{SHOOT_K=Math.max(0.1,Math.min(2,+p||0.8));return SHOOT_K;},
      shootKCfg:()=>SHOOT_K,
      /* 2026-11-07 新增：描述准确率 / 协同诬陷 / 诬陷真源 / 异形幽灵破坏的运行时读数与 A/B 开关 */
      setDesc:o=>{const D=SKSanity.DESC;if(o&&typeof o==='object'){
        if(o.on!=null)D.on=!!o.on;if(o.roomErr!=null)D.roomErr=+o.roomErr;
        if(o.kindErr!=null)D.kindErr=+o.kindErr;if(o.confLoss!=null)D.confLoss=+o.confLoss;
      }return Object.assign({},D);},
      descCfg:()=>Object.assign({},SKSanity.DESC),
      coFrameCfg:()=>Object.assign({},SKSanity.COFRAME),
      /* 2026-11-08 第 3 批：先发制人 / 注意力上限 的读数与开关 */
      firstCfg:()=>Object.assign({},SKSanity.FIRST),
      attnCfg:()=>Object.assign({},SKSanity.ATTN),
      setFirst:o=>{const F=SKSanity.FIRST;if(o&&typeof o==='object'){
        if(o.chance!=null)F.chance=+o.chance;
        if(o.firstLine!=null)F.firstLine=+o.firstLine;
        if(o.wgt!=null)F.wgt=+o.wgt;
        if(o.leadMul!=null)F.leadMul=+o.leadMul;
      }return Object.assign({},F);},
      setAttn:o=>{const A=SKSanity.ATTN;if(o&&typeof o==='object'){
        if(o.heardMax!=null)A.heardMax=Math.max(0,+o.heardMax|0);
      }return Object.assign({},A);},
      openingState:()=>({op:G.meet&&G.meet.ctx&&G.meet.ctx.opening?
        {by:G.meet.ctx.opening.by?G.meet.ctx.opening.by.i:null,
         target:G.meet.ctx.opening.target,
         allies:(G.meet.ctx.opening.allies||[]).map(x=>x.i)}:null,
        firstAccuses:G.firstAccuseN||0,
        openingHeard:G.openingHeardN||0}),
      heardOf:i=>{const a=G.agents[i];return a&&a.mind?(a.mind.heard||[]).slice():[];},
      attnState:()=>({max:SKSanity.ATTN.heardMax,
        dropped:G.heardDroppedN||0,
        overflow:G.heardOverflowN||0}),
      caughtLies:()=>G.caughtLieN||0,
      kindByFaction:()=>Object.assign({},G.kindByFaction||{}),
      /* 2026-11-08 发言系统：配额读数与配置 */
      speechCfg:()=>Object.assign({},SKSanity.SPEECH),
      /* 2026-11-08：人类完整证言 —— 门禁直接读一条指控句，断四要素 */
      accuseLineOf:i=>{const a=G.agents[i];return a?accuseLine(a,G.meet):null;},
      /* R13.10 自述词序探针：不依赖会议上下文也能取一句自述（门禁按**第一句**断词序）。 */
      alibiLineOf:(i,kind)=>{const a=G.agents[i];
        return a?alibiLine(a,{kind:kind||'day',ctx:{victimInfo:null,claims:[]}}):'';},
      /* 批量跑 n 局模拟并收集全部台词（含阵营），用于统计"证言四要素齐全率"。
         只有这个入口会打开 __recLines，正常对局与 1000 局蒙特卡洛不记录。 */
      simSpeechBatch:n=>{
        const out=[];
        const N=Math.max(1,Math.min(200,n|0));
        for(let k=0;k<N;k++){
          global.__recLines=[];
          const r=simGame({seed:20261108+k,dt:0.1,maxNights:15});
          for(const l of global.__recLines){
            out.push(l);
          }
          out.push({sep:1,firstAccuses:r.firstAccuses||0,alienMuted:r.alienMuted||0,
            speechAlien:r.speechAlien||0,speechHuman:r.speechHuman||0});
        }
        global.__recLines=null;
        return out;
      },
      speechState:()=>({
        alienSaid:(G.meet&&G.meet.alienSaid)||0,
        cap:SKSanity.SPEECH.alienLineCap,
        muted:G.alienMutedN||0,
        lines:(G.meet&&G.meet.lines)?G.meet.lines.length:0,
        newBadge:(()=>{const b=document.getElementById('m-new');
          return b?(b.classList.contains('on')?(+b.dataset.n||0):-1):null;})(),
      }),
      frameCfg:()=>Object.assign({},SKSanity.FRAME),
      misleadCfg:()=>Object.assign({},SKSanity.MISLEAD),
      ghostSabState:()=>({used:!!G.alienGhostSabUsed,dmg:G.dmg.length,
        count:(G.simStats&&G.simStats.ghostSabotages)||0,over:!!G.over}),
      /* 认错目标采样（门禁用）：直接给候选池规则一个确定的入口 */
      misIdPick:(w,i,x,y,r)=>{const a=G.agents[w];const o=(a&&misIdPick(a,i,x,y,r))||null;
        return o?o.i:null;},
      actionMisIdPick:(w,i,x,y)=>{const a=G.agents[w];const o=(a&&actionMisIdPick(a,i,x,y))||null;
        return o?o.i:null;},
      actionMisCfg:()=>Object.assign({},SKSanity.MISID.action),
      setHeardKinds:n=>{SKSanity.ALMOST.heardKinds=Math.max(0,Math.min(3,+n));return SKSanity.ALMOST.heardKinds;},
      almostCfg:()=>Object.assign({},SKSanity.ALMOST),
      setSocial:(pile,frame)=>{
        const S=SKSanity.SOCIAL;
        S.pileOn=Math.max(0,Math.min(0.98,+pile));
        S.frameFollow=Math.max(0,Math.min(1,frame==null?+pile:+frame));
        return {pileOn:S.pileOn,frameFollow:S.frameFollow};
      },
      socialCfg:()=>Object.assign({},SKSanity.SOCIAL),
      /* 只读探针：按当前局面重算一遍异形会踩谁（不写状态、不掷票）。 */
      alienSocialTarget:i=>{
        const a=G.agents[i];
        if(!a)return null;
        const pool=G.agents.filter(x=>x!==a&&x.alive&&!x.downed&&!isMate(a,x.i));
        return alienSocialPick(a,pool);
      },
      /* 只读探针：顺势构陷会挑谁（同上，不写状态）。 */
      alienFrameTarget:i=>{
        const a=G.agents[i];
        if(!a)return null;
        const pool=G.agents.filter(x=>x!==a&&x.alive&&!x.downed&&!isMate(a,x.i));
        const f=alienFrameTarget(a,pool);
        return {i:f.t?f.t.i:null,why:f.why,heat:f.heat||0};
      },
      setHypGap:v=>{SKSanity.MIND.hypGap=+v;return SKSanity.MIND.hypGap;},
      hypEvidenceOf:(w,i)=>SKT2AI.hypothesisEvidence(G.agents[w],i),
      /* A/B 归因：loose 还原 2026-11-06 之前的宽松判据，off 彻底关闭弃权。
         只作用于本次运行（改 SKSanity 表），不写回磁盘真源。 */
      setHypMode:m=>{
        const M=SKSanity.MIND;
        if(m==='loose'){
          M.hypGap=0.12;M.hypMinTop=0.25;M.hypMinEvidence=0;
          M.hypRequireDirect=0;M.hypRequireIndependent=0;
        }else if(m==='tight'){
          M.hypGap=0.08;M.hypMinTop=0.34;M.hypMinEvidence=2;
          M.hypRequireDirect=1;M.hypRequireIndependent=1;
        }else if(m==='off'){M.hypGap=-1;}
        return {mode:m,gap:M.hypGap,minTop:M.hypMinTop,
          minEvidence:M.hypMinEvidence,direct:M.hypRequireDirect,
          independent:M.hypRequireIndependent};},
      witnessCtxMul:(x,y,n)=>witnessCtxMul(x,y,n),
      setLightState:v=>{G.lightState=v;return G.lightState;},
      memKindsOf:i=>{const a=G.agents[i];return a&&a.mind?
        (a.mind.mem||[]).map(e=>e.kind):[];},
      /* 门禁专用：在当前会议上，用模拟口径（push 立即执行）跑一遍 startChatter，
         验证 2026-11-06 的模拟保真度修复。只读计数，跑完恢复 simMode/simStats。 */
      simChatterProbe:()=>{
        const m=G.meet;if(!m)return null;
        const oldMode=G.simMode,oldStats=G.simStats;
        G.simMode=true;G.simStats={};
        const lines0=(m.lines||[]).length;
        const talk0=G.agents.reduce((s,a)=>s+(a.talkN||0),0);
        stopChatter();
        try{startChatter(m);}catch(e){G.simMode=oldMode;G.simStats=oldStats;return {err:String(e)};}
        const out={lines:(m.lines||[]).length-lines0,
          talkDelta:G.agents.reduce((s,a)=>s+(a.talkN||0),0)-talk0,
          discussLines:G.simStats.discussLines||0,
          planN:m.plan?m.plan.n:null,
          vouches:(m.ctx&&m.ctx.vouches||[]).length,
          vouchHeard:G.simStats.vouchHeard||0};
        G.simMode=oldMode;G.simStats=oldStats;
        return out;},
      /* 门禁专用：强制一名 AI 当众背书，验证 heard_vouch 通道与 vouches 登记。 */
      forceEndorse:(by,tgt)=>{
        const x=G.agents[by],subj=G.agents[tgt];if(!x||!subj)return null;
        x.mind.cred=x.mind.cred||{};x.mind.cred[tgt]=0.95;
        const mm=G.meet&&G.meet.ctx;
        const v0=mm?(mm.vouches||[]).length:0;
        const h0=G.agents.filter(w=>w!==x&&(w.mind&&w.mind.mem||[])
          .some(e=>e.kind==='heard_vouch')).length;
        pushEndorse(fn=>fn(),[x]);
        return {vouches:(mm?(mm.vouches||[]).length:0)-v0,
          heardDelta:G.agents.filter(w=>w!==x&&(w.mind&&w.mind.mem||[])
            .some(e=>e.kind==='heard_vouch')).length-h0,
          top:topCred(x)?topCred(x).i:null};},
      talkNOf:i=>{const a=G.agents[i];return a?(a.talkN||0):null;},
      setTalkN:(i,v)=>{const a=G.agents[i];if(!a)return null;a.talkN=v;return a.talkN;},
      sequenceCueOf:(w,i)=>sequenceCue(G.agents[w],i),
      statementRelationOf:tgt=>statementRelation(
        (G.meet&&G.meet.ctx&&G.meet.ctx.testimony)||[],
        (G.meet&&G.meet.ctx&&G.meet.ctx.vouches)||[],tgt),
      vouches:()=>G.meet&&G.meet.ctx?(G.meet.ctx.vouches||[]).slice():[],
      disguiseOrder:i=>{const a=G.agents[i];if(!a)return null;
        const L=SKSanity.LENS;
        return disguiseOptions(a).map(o=>({credKey:o.credKey,hot:o.hot||0,lr:L.lr(o.credKey)}));},
      ghostCap:()=>GHOST_TASK_CAP,
      medbotStun:()=>MEDBOT_REVIVE_STUN,
      stunOf:i=>{const a=G.agents[i];return a?+((a.stunT||0)).toFixed(2):null;},
      setStun:(i,v)=>{const a=G.agents[i];if(!a)return null;a.stunT=v;return +a.stunT.toFixed(2);},
      sightCfg:()=>Object.assign({},SKSanity.SIGHT),
      /* 终结者时刻：状态只读 + 手动触发一次检查（门禁把 G.night 推到阈值再调它，
         不用真跑十夜）。 */
      terminator:()=>({on:!!G.terminator,revealAll:!!G.revealAll,night:G.night,
        cfg:Object.assign({},SKSanity.TERMINATOR),
        bullets:G.agents.map(a=>a.bullet|0)}),
      checkTerminator:()=>checkTerminator(),
      meetCfg:()=>Object.assign({},SKSanity.MEET),
      rushT:i=>{const a=G.agents[i];return a?+a.rushT.toFixed(2):null;},
      setRush:(i,v)=>{const a=G.agents[i];if(!a)return null;a.rushT=v;return +a.rushT.toFixed(2);},
      secRange:()=>SEC_RANGE,
      qualDesk:()=>{const q=roundTableClaimSpot();return q?{x:q.x,y:q.y,label:q.label}:null;},
      doors:()=>G.doors.map(d=>({id:d.id,x:d.x,y:d.y,horiz:d.horiz,
        open:Math.round(d.open*100)/100,target:d.target,
        scanT:+Math.max(0,Math.min(DOOR_SCAN_TIME,d.scanT||0)).toFixed(2),
        scanning:doorScanRule(d)&&!(G.terminator&&!/:bridge$/.test(d.id))&&(d.scanT||0)>0&&(d.scanT||0)<DOOR_SCAN_TIME,
        locked:doorScanRule(d)&&!(G.terminator&&!/:bridge$/.test(d.id))&&(d.scanT||0)<DOOR_SCAN_TIME})),
      doorBlock:(x1,y1,x2,y2)=>doorBlockedSegment(x1,y1,x2,y2),
      doorTick:dt=>{doorTick(dt==null?0.2:dt);return G.doors.map(d=>({
        id:d.id,open:Math.round(d.open*100)/100,target:d.target}));},
      setDoor:(id,open)=>{const d=G.doors.find(q=>q.id===id);if(!d)return null;
        d.open=d.target=Math.max(0,Math.min(1,+open||0));
        return {id:d.id,open:d.open,target:d.target};},
      los:(x1,y1,x2,y2)=>losNow(x1,y1,x2,y2),
      stepOnce:(dt,sp)=>{stepMove(G.me,dt==null?0.2:dt,sp||moveSpeed(G.me));return [G.me.x,G.me.y];},
      walkAgent:(i,steps,dt)=>{
        const a=G.agents[i];if(!a)return null;
        for(let n=0;n<(steps||1);n++){
          doorTick(dt||0.05);
          if(!a.path||!a.path.length)break;
          stepMove(a,dt||0.05,moveSpeed(a));
        }
        return {x:a.x,y:a.y,left:a.path?a.path.length:0,stuck:a._stuckT||0};
      },
      state:()=>G.agents.map(a=>({i:a.i,name:a.name,alien:a.alien,alive:a.alive,ghost:a.ghost,
        qual:a.qual,qualPending:a.qualPending||0,
        downed:a.downed,detained:!!a.detained,detainedT:a.detainedT||0,body:bodyPos(a),cause:a.deathCause,ghostPts:a.ghostPts||0,
        bullet:a.bullet|0,medkit:a.medkit|0,
        wound:a.alive?(a.woundCause||null):(a.deathCause||null),searched:!!a.searched,
        downRoom:a.downRoom||null,
        room:roomIdAt(a.x,a.y),draggedBy:a.draggedBy,bodyMoved:a.bodyMoved,drag:a.drag,
        redT:+(a.redT||0).toFixed(2),hides:a._hides||0,
        deathRoom:a.deathRoom,killedBy:a.killedBy})),
      /* P0 影子探针（2026-11-19）：只读派生 T/E，不改任何决策。
         用法：_t.trustShadow(观察者席, 目标席) → {T,h,hOld,E,locked,sus,cred} */
      trustShadow:(o,i)=>{const a=G.agents[o];return (global.SKTrust&&a)?SKTrust.impression(a,i):null;},
      bodyInfo:i=>bodyInfo(G.agents[i]),
      mind:i=>{const a=G.agents[i];if(!a||!a.mind)return null;
        /* 2026-11-20「一切分数化」：旧字段是 T/E 的兼容读出视图，不再是独立账本。
           门禁断言照旧读 sus/cred/trust/grudge/reliability，但底层只有 T/E 两本账。 */
        const TV=a.mind.T||{}, EV=a.mind.E||{};
        const credView={},susView={},trustView={},grudgeView={},reliaView={};
        const ids=new Set([...Object.keys(TV),...Object.keys(a.mind.sus||{}),
          ...Object.keys(a.mind.cred||{}),...Object.keys(EV),...Object.keys(a.mind.reliability||{})]);
        const prior=(G.priorT!=null)?G.priorT:SKSanity.AXIS.priorPool*(10/13);
        for(const k of ids){
          const raw=TV[k]||0, E=EV[k]||0;
          /* 2026-11-21 用户第三批裁定（0~200 分制）：
             sus 视图 = (prior − T)/200（相对先验的信任跌落，硬确证 −999 → 1）；
             cred 视图 = (T − prior)/200（信任盈余，200 封顶 → 1）；确证态单侧拉满。 */
          const isCert=Math.abs(raw)>=SKSanity.AXIS.certFloor;
          if(isCert){ if(raw<0){susView[k]=1;credView[k]=0;}
                      else {credView[k]=1;susView[k]=0;} }
          else{
            const dv=(prior-raw)/SKSanity.AXIS.cap;
            if(dv>0)susView[k]=+dv.toFixed(3);
            else credView[k]=+(-dv).toFixed(3);
          }
          if(E>0)trustView[k]=E/100;else if(E<0)grudgeView[k]=-E/100;
          reliaView[k]=Math.max(SKSanity.RELIA.min,Math.min(SKSanity.RELIA.max,
            SKSanity.RELIA.base+(raw-prior)/SKSanity.AXIS.cap*0.5));
        }
        return {mem:a.mind.mem.slice(-24),sus:susView,
          why:JSON.parse(JSON.stringify(a.mind.why)),alert:a.mind.alert,noise:a.mind.noise,
          seenBy:Object.assign({},a.mind.seenBy),
          known:JSON.parse(JSON.stringify(a.mind.known||{})),
          alibi:JSON.parse(JSON.stringify(a.mind.alibi||{})),
          humanT:Object.assign({},a.mind.humanT||{}),
          cred:credView,
          credWhy:JSON.parse(JSON.stringify(a.mind.credWhy||{})),
          reliability:reliaView,
          almost:JSON.parse(JSON.stringify(a.mind.almost||{foe:{},friend:{}})),
          claimHist:(a.mind.claimHist||[]).map(c=>({night:c.night,room:c.room})),
          susNight:Object.assign({},a.mind.susNight||{}),
          ally:Object.assign({},a.mind.ally||{}),
          entropy:a._entropy,
          mates:Object.assign({},a.mates||{}),
          redSeen:Object.assign({},a.mind.redSeen||{}),
          grudge:grudgeView,
          trust:trustView,
          T:Object.assign({},TV),E:Object.assign({},EV)};},
      /* 门禁用：立刻跑一轮感知（正常由 update 每 0.4 秒调用） */
      track:()=>{for(const a of G.agents)if(a.alive&&(!a.downed||a.draggedBy!=null))trackNight(a);return true;},
      /* 异形现在锁的是谁（取消全图锁敌后，门禁要能看见"候选池空了"这个状态） */
      targetOf:i=>{const a=G.agents[i];return a&&a.target?a.target.i:null;},
      knownOf:i=>{const a=G.agents[i];if(!a||!a.mind)return null;
        return JSON.parse(JSON.stringify(a.mind.known||{}));},
      aiReportUsed:()=>!!G.aiReportUsed,
      invHist:()=>G.inv
    };
    
    Object.assign(global.SKV3,{
      setSfxVolume:v=>SND.setMaster(v),
      getSfxVolume:()=>SND.getMaster(),
      togglePauseGame:()=>{ if(G&&!G.over&&!G.meet&&!G.inspect) togglePause(); },
      isPaused:()=>!!(G&&G.paused),
      playSfx:n=>{ const f=SND[n]; if(typeof f==='function'){try{f(0.8);}catch(e){}} }
    });
    resize();newGame();G.aimX=G.me.x+1;G.aimY=G.me.y;
    rafId=requestAnimationFrame(loop);
    return function(){
      DEAD=true;
      cancelAnimationFrame(rafId);
      clearInterval(meetingTick);
      stopChatter();
    };
  }


  /* 开始页入口：把 #btn-v3 绑到 start()（不新开页面） */
  function bindEntry(){
    var b=document.getElementById('btn-v3');
    if(b && !b.__v3bound){
      b.__v3bound=1;
      b.addEventListener('click', function(e){ e.preventDefault(); start(); });
    }
  }
  bindEntry();
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', bindEntry);

  global.SKV3 = { start: start, stop: stop, isOpen: function () { return booted; } };
})(window);

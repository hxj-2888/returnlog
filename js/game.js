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
     主循环 dt 被钳制后模拟时间落后墙钟（旁观者直线飞行断言会掉到 2.4 米）。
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

  const HTML = global.SKUITemplates.HTML;

  let MAP = (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) || global.SKMapData;
  if (global.SKMaps && typeof global.SKMaps.onChange === 'function') {
    global.SKMaps.onChange(function (m) { if (m) MAP = m; });
  }

  let booted = false;
  let shutdown = null;

  let ROLE_WANT = 'human';
  /* 对局模式（2026-11-21）：classic = 15 人 4 形不互认；trio = 15 人 3 形互认；
     V4.2 起缺省模式改为硬核战术「热点争夺 control」，显式传入 trio/classic 完全兼容。 */
  let GAME_MODE = 'control';
  /* V4.2 碰撞线框审查模式：默认完全关闭，开启后仅在渲染层叠加半透明线框 */
  let COLLISION_DEBUG = false;
  let MODE_OPTS_WANT = null;
  let BRAWL_DUR_WANT = 90;
  let BRAWL_FOG_WANT = 0; /* 0=明亮版(透视) 1=正常版(经典视野) 2=迷雾版(全船断电+经典视野) */
  /* 开始页传来的本局名单（玩家名 + 14 个 AI 名）。null = 用默认 15 名。 */
  let ROLE_ROSTER = null;
  function _urlParam(name) {
    try {
      if (typeof URLSearchParams === 'function') {
        var v = new URLSearchParams(location.search).get(name);
        return v == null ? null : v;
      }
    } catch (_) {}
    return null;
  }

  /* 模式归一：扩展模式走 SKModes 注册表；显式 trio/classic 完整保留；缺省/未知回退硬核战术 control */
  function _resolveStartMode(mode, role) {
    if (mode && global.SKModes && global.SKModes.has(mode)) return mode;
    if (mode === 'trio' || role === 'trio') return 'trio';
    if (mode === 'classic') return 'classic';
    if (mode === 'brawl') return 'brawl';
    if (mode === 'bio') return 'bio';
    return 'control';
  }

  /* 双战区硬校验：Map 1 仅上层社会推理/生化；Map 2 仅下层战术对抗/防卫/护送/生化。
     命中不匹配时按 SKMaps.mapForMode 纠正到模式绑定地图（trio/classic→map1，control/demolition/brawl/escort→map2）。 */
  function _enforceMapSupportsMode(mode) {
    if (!global.SKMaps || typeof global.SKMaps.supportsMode !== 'function' || typeof global.SKMaps.use !== 'function') return;
    var cur = (typeof global.SKMaps.current === 'function') ? global.SKMaps.current() : null;
    var curId = cur && cur.id;
    if (!curId || global.SKMaps.supportsMode(curId, mode)) return;
    var zoneId = (curId === 'map1') ? 'deck1' : 'deck2';
    var target = (typeof global.SKMaps.mapForMode === 'function') ? global.SKMaps.mapForMode(mode, zoneId) : null;
    if (!target) {
      if (mode === 'trio' || mode === 'classic') target = 'map1';
      else if (mode === 'control' || mode === 'demolition' || mode === 'brawl' || mode === 'escort') target = 'map2';
    }
    if (target && target !== curId) {
      try { global.SKMaps.use(target); } catch (_) {}
    }
  }

  function start(role, roster, mode, opts) {
    if (booted) return;
    MODE_OPTS_WANT = (opts && typeof opts === 'object') ? opts : null;
    /* URL 参数兜底：显式 mode / map 与测试 API 同源，先定模式再校验地图支持 */
    var urlMode = _urlParam('mode');
    var urlMap = _urlParam('map') || _urlParam('mapId');
    var wantModeArg = (mode != null && mode !== '') ? mode : (urlMode || null);
    GAME_MODE = _resolveStartMode(wantModeArg, role);
    var wantMapId = (MODE_OPTS_WANT && MODE_OPTS_WANT.mapId) || urlMap || null;
    if (wantMapId && global.SKMaps && typeof global.SKMaps.use === 'function') {
      if (typeof global.SKMaps.supportsMode === 'function' && !global.SKMaps.supportsMode(wantMapId, GAME_MODE)) {
        var _zoneWant = (wantMapId === 'map1') ? 'deck1' : 'deck2';
        var _fixMap = (typeof global.SKMaps.mapForMode === 'function') ? global.SKMaps.mapForMode(GAME_MODE, _zoneWant) : null;
        if (!_fixMap) _fixMap = (GAME_MODE === 'trio' || GAME_MODE === 'classic') ? 'map1' : 'map2';
        wantMapId = _fixMap;
      }
      try { global.SKMaps.use(wantMapId); } catch (_) {}
    } else {
      _enforceMapSupportsMode(GAME_MODE);
    }
    const _curMap = (global.SKMaps && typeof global.SKMaps.current === 'function' && global.SKMaps.current()) || global.SKMapData;
    if (_curMap && _curMap !== MAP) {
      MAP = _curMap;
      if (global.SKGeo && typeof global.SKGeo.rebuild === 'function') {
        try { global.SKGeo.rebuild(MAP); } catch (_) {}
      }
    }
    ROLE_WANT = (role === 'alien' || role === 'trio') ? 'alien'
      : (role === 'spect' ? 'spect' : (role === 'design' ? 'design' : (String(role || '').startsWith('tutorial') ? role : 'human')));
    ROLE_ROSTER = (roster && typeof roster === 'object') ? {
      me: String(roster.me || '').slice(0, 12),
      ai: Array.isArray(roster.ai)
        ? roster.ai.slice(0, 14).map(function (n) { return String(n || '').slice(0, 12); })
        : null
    } : null;
    var pk=document.getElementById('pick'); if(pk) pk.style.display='none';
    booted = true;
    /* 局内界面样式已外置至 css/screens/templates.css（index.html 统一加载），不再注入样式表节点 */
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
    if (global.SKTutorial && global.SKTutorial.onGameStop) global.SKTutorial.onGameStop();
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
  const FLOOR={bridge:'cozy/tiles/floor-carpet-blue.webp',ecosys:'cozy/tiles/floor-grate.webp',
    engine:'cozy/tiles/floor-grate.webp',power:'cozy/tiles/floor-steel-vent.webp',
    transit:'cozy/tiles/floor-carpet-beige.webp',fun:'cozy/tiles/floor-carpet-beige.webp',warehouse:'cozy/tiles/floor-steel.webp',
    cam:'cozy/tiles/floor-steel-bolts.webp',med:'cozy/tiles/floor-lab.webp',
    armory:'cozy/tiles/floor-hazard.webp'};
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
    warehouse_pallet:'crate',warehouse_packbench:'table',warehouse_receiving:'table',
    airlock_hatch:'locker',airlock_manifold:'cooler',airlock_cylrack:'rack',
    airlock_cabinets:'locker',airlock_console:'console',airlock_console_e:'terminal',
    airlock_gauges:'console',airlock_panel:'terminal',airlock_cabinets_se:'locker',
    airlock_pump:'rack',airlock_pipebox:'crate',airlock_tank:'cooler',
    airlock_tankbox:'console',airlock_cabinets_sw:'locker',airlock_vent:'console'};
  const COVER_MATERIAL={
    /* steel (28) */
    bridge_column:'steel',bridge_sideboard:'steel',power_switchgear:'steel',power_transformer:'steel',
    power_breakerbank:'steel',engine_cylinder:'steel',engine_partscart:'steel',engine_compressor:'steel',
    engine_toolbench:'steel',engine_fusepanel:'steel',med_surgery:'steel',med_sterilizer:'steel',
    med_supplycart:'steel',med_bed:'steel',transit_servicecounter:'steel',transit_platecart:'steel',
    transit_trayreturn:'steel',ecosys_oxygen:'steel',ecosys_irrigation:'steel',
    airlock_cylrack:'steel',airlock_cabinets:'steel',airlock_cabinets_se:'steel',
    airlock_cabinets_sw:'steel',airlock_pump:'steel',airlock_pipebox:'steel',
    airlock_tank:'steel',airlock_tankbox:'steel',airlock_vent:'steel',
    /* glass (22) */
    bridge_holoscreen:'glass',bridge_navconsole:'glass',bridge_recorddesk:'glass',cam_screenwall:'glass',
    cam_opsdesk:'glass',cam_codecrack:'glass',cam_servercab:'glass',ecosys_tank:'glass',
    ecosys_climate:'glass',power_gauge:'glass',transit_drinkbar:'glass',fun_arcade:'glass',
    fun_racer:'glass',fun_jukebox:'glass',med_monitor:'glass',med_ventilator:'glass',
    med_medcab:'glass',warehouse_terminal:'glass',
    airlock_console:'glass',airlock_console_e:'glass',airlock_gauges:'glass',airlock_panel:'glass',
    /* wood (14) */
    warehouse_pallet:'wood',warehouse_packbench:'wood',warehouse_receiving:'wood',armory_ammocrate:'wood',
    armory_issuedesk:'wood',cam_archivebox:'wood',transit_diningtable:'wood',fun_gametable:'wood',
    fun_stool:'wood',bridge_table:'wood',bridge_chair:'wood',ecosys_tree:'wood',
    ecosys_shrub:'wood',ecosys_growrack:'wood',
    /* armor (9) */
    engine_reactor:'armor',armory_gunrack:'armor',armory_workbench:'armor',armory_vise:'armor',
    armory_targetlane:'armor',airlock_hatch:'armor',airlock_manifold:'armor',
    warehouse_rack_west:'armor',warehouse_rack_east:'armor'
  };
  /* 四档掩体方向性受击面积缩减回退表：模块级常驻，避免 tickBullets 每发子弹重复分配 */
  const _LOW_FALLBACK={bridge_table:1,bridge_sideboard:1,bridge_navconsole:1,bridge_recorddesk:1,transit_diningtable:1,transit_servicecounter:1,transit_drinkbar:1,fun_gametable:1,med_bed:1,med_surgery:1,med_monitor:1,med_ventilator:1,armory_workbench:1,armory_ammocrate:1,armory_issuedesk:1,armory_vise:1,warehouse_pallet:1,warehouse_packbench:1,warehouse_receiving:1,warehouse_terminal:1,engine_toolbench:1,engine_fusepanel:1,power_gauge:1,cam_opsdesk:1,cam_codecrack:1,ecosys_irrigation:1,ecosys_climate:1,ecosys_shrub:1,airlock_console:1,airlock_console_e:1,airlock_panel:1,airlock_gauges:1,airlock_pump:1,airlock_pipebox:1};
  const _KNEE_FALLBACK={bridge_chair:1,fun_stool:1,med_supplycart:1,transit_platecart:1,transit_trayreturn:1,engine_partscart:1,cam_archivebox:1,ecosys_tree:1,airlock_vent:1};
  const _GLASS_FALLBACK={ecosys_tank:1,bridge_holoscreen:1,cam_screenwall:1};
  const _cmoCache=new Map();
  let _cmoOwner=null;
  function _coverMetaOf(kind){
    const owner=(global.SKMaps&&typeof global.SKMaps.current==='function')?global.SKMaps.current():null;
    if(owner!==_cmoOwner){_cmoCache.clear();_cmoOwner=owner;}
    if(_cmoCache.has(kind))return _cmoCache.get(kind);
    let out=null;
    if(global.SKMaps&&typeof global.SKMaps.coverMeta==='function'){
      const m=global.SKMaps.coverMeta(kind);
      if(m)out=m;
    }
    if(!out){
      const mat=COVER_MATERIAL[kind]||'steel';
      if(_LOW_FALLBACK[kind])out={tier:'low',blocksMove:true,blocksSight:false,blocksBullet:false,hitRMul:0.65,material:mat};
      else if(_KNEE_FALLBACK[kind])out={tier:'knee',blocksMove:kind!=='airlock_vent',blocksSight:false,blocksBullet:false,hitRMul:0.85,material:mat};
      else if(_GLASS_FALLBACK[kind])out={tier:'glass',blocksMove:true,blocksSight:false,blocksBullet:true,hitRMul:0,material:'glass'};
      else out={tier:'high',blocksMove:true,blocksSight:true,blocksBullet:true,hitRMul:0,material:mat};
    }
    _cmoCache.set(kind,out);
    return out;
  }
  const furnSprite=k=>FURN_V2[k]||FURN[k]||'crate';
  let _sceneAssetsPreloaded = false;
  function preloadSceneAssets(){
    if(_sceneAssetsPreloaded) return;
    _sceneAssetsPreloaded = true;
    const ensure = (k, src) => { if (!IMG[k]) loadImg(k, src); };
    const ensureOpt = (k, src) => { if (!IMG[k]) SKAssets.loadOptional(k, src); };
    /* 大图先发：base/door 等已由 SKAssets Tier 1 触发，这里只补齐对局专用场景贴图 */
    const _mapBaseSrc = (global.SKAssets && typeof global.SKAssets.getMapBaseSrc === 'function') ? global.SKAssets.getMapBaseSrc() : 'v4/base-lit.webp';
    if (_mapBaseSrc) ensure('base', _mapBaseSrc);
    ensureOpt('corr_wall_h','v4/facility/corr-wall-h.webp');
    ensureOpt('corr_wall_v','v4/facility/corr-wall-v.webp');
    ensureOpt('corr_wall_d1','v4/facility/corr-wall-d1.webp');
    ensureOpt('corr_wall_d2','v4/facility/corr-wall-d2.webp');
    ensure('door','v4/tex/door-panel.webp');
    /* BUG-16：map2-door-panel.webp 不在受控资产清单内，Map 2 统一复用 door-panel.webp，避免每次进图必发 404 */
    for(const k in FLOOR) ensure('fl_'+k,FLOOR[k]);
    const FSET=new Set(Object.values(FURN));
    for(const f of FSET) ensure('fu_'+f,'cozy/furniture/'+f+'.webp');
    for(let i=1;i<=15;i++) ensure('cr_'+i,'crew/crew-'+String(i).padStart(2,'0')+'.webp');
    /* 设施 2.5D 贴图（tools/gen-facility-sprites.py · SDXL 出图 + 统一调色抠图）：
       与 Blender 底图共用同一套冷暗配色；未就绪时 drawFacilities 自动回退到
       原来的 Canvas 造型，file:// 冷启动也不会出现空白设施。 */
    ensure('fx_medbot','v4/facility/medbot.webp');
    ensure('fx_secbot','v4/facility/secbot.webp');
    /* 特效贴图（tools/gen-facility-sprites.py --fx · 纯黑底 + 加色混合）：
       完成任务 = 全息完成光环 / 维修 = 焊花。没就绪时 drawFx 自动回退矢量画法。 */
    ensure('fx_task','v4/facility/fx-task.webp');
    ensure('fx_weld','v4/facility/fx-weld.webp');
    ensure('fx_arc','v4/facility/fx-arc.webp');
    /* 补给站：tools/blender-fx.py 用 Blender 渲染（SDXL 材质 + 与底图同一台相机/同一套灯）。
       fx-weld / fx-arc 是 2×2 图集（4 帧），fx-task 是单帧。 */
    ensure('tool_wrench','v4/facility/tool-wrench.webp');
    /* 电闸拉杆（2026-11-20 用户裁定「拉电闸做一个专门的动画，就和电路维修一样」）：
       千问本地模型出图 → 白底抠图 → breaker-lever.png。拉闸/合闸时随进度扳动，
       与 tool_wrench 同一套「放大工具贴图 + 火花 + 进度弧」表现，未就绪时回退矢量画法。
       2026-11-22：该图尚未出图入仓，登记为可选贴图 —— 缺图只走矢量回退，不再卡住加载门。
       出图落盘到 assets/scene/v4/facility/breaker-lever.png 后自动生效，无需改代码。 */
    ensureOpt('tool_breaker_lever','v4/facility/breaker-lever.webp');
    ensure('fx_supply_ammo','v4/facility/supply-ammo.webp');
    ensure('fx_supply_med','v4/facility/supply-med.webp');
    /* 2027-01-01 正统美术落地：c4_bomb / ammo_pack 虽登记在 SKAssets core 包，
       但运行时加载只走 TIER1/TIER2/preloadSceneAssets 三条链，此前漏接导致 IMG 恒空、
       demolition.js 与 render.js 长期走代码兜底方块。在此真正 loadImg 加载生效。 */
    ensure('c4_bomb','assets/ui/c4-bomb.png');
    ensure('ammo_pack','assets/ui/ammo-pack.png');
    ensure('knife_throw','assets/ui/knife-throw.png');
    /* R4 多材质受击动画与持久弹孔贴花（真 RGBA 透明 WebP） */
    ensure('fx_impact_steel','assets/fx/impact-steel-sheet.webp');
    ensure('fx_impact_glass','assets/fx/impact-glass-sheet.webp');
    ensure('fx_impact_wood','assets/fx/impact-wood-sheet.webp');
    ensure('fx_impact_armor','assets/fx/impact-armor-sheet.webp');
    ensure('fx_decal_steel','assets/fx/decal-steel.webp');
    ensure('fx_decal_glass','assets/fx/decal-glass.webp');
    ensure('fx_decal_wood','assets/fx/decal-wood.webp');
    ensure('fx_decal_armor','assets/fx/decal-armor.webp');
    /* 通风管道口（2026-11-10 写实版）：千问出百叶风口贴图 + Blender 渲染 8 舱精灵，
       边圈按 PIPE_TINT 舱室配色；不再矢量直接画。冷启动未加载完时回退暗色矩形不留白。 */
    for(const q of MAP.pipes) ensure('pipe_'+q.room,'v4/facility/pipe-port-'+q.room+'.webp');
    /* 监控台 / 电闸的贴图不再进运行时：它们的本体由 Blender 底图烘出来，
       面板与屏幕材质走 assets/scene/v4/tex/facility-*.png（见 tools/blender-ship.py）。
       assets/scene/v4/facility/monitor.png / breaker.png 保留为素材库。 */
  }
  /* 非 ?test 入口页将对局专用重贴图挂入 Tier 2 空闲静默预加载，不阻塞首屏 #boot-loader */
  if (!/[?&]test\b/.test(location.search)) {
    if (SKAssets && typeof SKAssets.registerTier2Task === 'function') SKAssets.registerTier2Task(preloadSceneAssets);
    else preloadSceneAssets();
  }
  function boot() {
    'use strict';
    /* 夜晚时长：120 → 100 → 90 → **75 秒**（2026-11-02 节奏批）。
       会议不再从夜晚时间里扣（会议期间夜里时钟暂停），而且每夜最多 2 场会议，
       所以这 75 秒是**纯干活时间** —— 一次任务 12 秒站桩 + 走过去，
       一个夜大概够做完 2~3 个任务。
       2026-11-03：数值搬到 SKSanity.NIGHT.len（**没改数**），蒙特卡洛报告要从纯模块读配置。 */
    const M=MAP, NIGHT=SKSanity.NIGHT.len;
    function roomByTag(tag,fallbackId){
      if(global.SKMaps&&typeof global.SKMaps.roomByTag==='function'){
        const r=global.SKMaps.roomByTag(tag);
        if(r)return r;
      }
      const fid=fallbackId||tag;
      return M.rooms.find(r=>r.id===fid)||null;
    }
    function isRoomTag(roomOrId,tag){
      if(!roomOrId||!tag)return false;
      if(typeof roomOrId==='object'){
        if(roomOrId.id===tag)return true;
        if(Array.isArray(roomOrId.tags)&&roomOrId.tags.indexOf(tag)>=0)return true;
      }
      const id=typeof roomOrId==='string'?roomOrId:roomOrId.id;
      if(!id)return false;
      if(id===tag)return true;
      const tagged=roomByTag(tag);
      return !!(tagged&&tagged.id===id);
    }
    /* ?test / ?test&randomseat：门禁探针模式 —— 小游戏自动解题，不弹遮罩。
       ?test&mini：跳过开局会议但**保留**小游戏遮罩，用来试玩/验证接入路径。 */
    const TEST_RUN=/[?&]test\b/.test(location.search)&&!/[?&]mini\b/.test(location.search);
    let SIM_RUN=false;   /* 批量模拟：跳过渲染/HUD/音效/自动不变量，只跑对局逻辑 */
    const TEST=/[?&]test\b/.test(location.search);
    preloadSceneAssets();
    if (!TEST && SKAssets && typeof SKAssets.ensureTier2 === 'function') SKAssets.ensureTier2();
    /* ?test&randomseat：门禁探针专用 —— 仍跳过开局会议，但**不固定席位**，
       用来验证"每局随机"这条真实路径。普通 ?test 仍固定 0 号，保证夹具稳定。 */
    const TEST_SEAT_RANDOM=TEST&&/[?&]randomseat\b/.test(location.search);
    const DEV0=/[?&#]dev\b/.test(location.search+location.hash);
    const STRICT=/[?&]strict\b/.test(location.search);
    
    /* ---------------- 几何 / 寻路（js/engine/geo.js + SKCorridorCover 动态走廊掩体） ---------------- */
    const {
      CW, GS, GW, GH,
      inPoly, d2seg, inCorr, roomAt,
      free: _geoFree, nearestFree: _geoNearestFree,
      pathClear: _geoPathClear, smoothPath: _geoSmoothPath, astar: _geoAstar,
      canStand: _geoCanStand, resolveMove: _geoResolveMove, pushOutStatic: _geoPushOutStatic,
      inRoomMain: _geoInRoomMain, roomMainPoint: _geoRoomMainPoint,
      idx, segX, los: _geoLos, losWalls,
    } = global.SKGeo;

    const CORR_PAD = 0.12;
    const MOVE_R = (global.SKGeo && global.SKGeo.AGENT_R) || 0.30;
    /* V4.2：实时移动/滑墙统一走连续几何精确碰撞（不再读 0.4 米寻路网格） */
    function moveOk(x, y) { return _geoCanStand(x, y, MOVE_R); }
    const _corrBlockMask = new Uint8Array(GW * GH);
    let _hasCorrWalls = false;

    function isSolidCover(c){
      if(!c)return false;
      if(c.walkable||c.passable)return false;
      const k=String(c.kind||'');
      if(k==='pond'||k==='ecosys_pond'||k==='rug'||k==='floor_rug'||k==='carpet')return false;
      return (c.w>0&&c.h>0);
    }
    function getCorridorWalls(){
      if(global.SKCorridorCover&&typeof global.SKCorridorCover.getWalls==='function'){
        const w=global.SKCorridorCover.getWalls();
        return Array.isArray(w)?w:[];
      }
      return [];
    }
    function rebuildCorridorWalkMask(){
      _corrBlockMask.fill(0);
      const cw=getCorridorWalls();
      _hasCorrWalls=cw.length>0;
      if(!_hasCorrWalls)return;
      const cc=global.SKCorridorCover;
      const hasOBBPoint=!!(cc&&typeof cc.pointInWall==='function');
      for(let i=0;i<cw.length;i++){
        const c=cw[i];
        if(!c||!(c.w>0)||!(c.h>0))continue;
        const gx0=Math.max(0,Math.floor((c.x-CORR_PAD)/GS));
        const gy0=Math.max(0,Math.floor((c.y-CORR_PAD)/GS));
        const gx1=Math.min(GW-1,Math.floor((c.x+c.w+CORR_PAD)/GS));
        const gy1=Math.min(GH-1,Math.floor((c.y+c.h+CORR_PAD)/GS));
        for(let gy=gy0;gy<=gy1;gy++){
          const row=gy*GW;
          for(let gx=gx0;gx<=gx1;gx++){
            const cx=(gx+0.5)*GS, cy=(gy+0.5)*GS;
            const hit=hasOBBPoint
              ? cc.pointInWall(c,cx,cy,CORR_PAD)
              : (cx>c.x-CORR_PAD&&cx<c.x+c.w+CORR_PAD&&cy>c.y-CORR_PAD&&cy<c.y+c.h+CORR_PAD);
            if(hit){
              _corrBlockMask[row+gx]=1;
            }
          }
        }
      }
    }
    const segHitsAABB = SKGeo.segHitsAABB;
    function coverBlocksRay(x0,y0,x1,y1){
      if(M&&M.cover){
        const sMinX=x0<x1?x0:x1,sMaxX=x0>x1?x0:x1,sMinY=y0<y1?y0:y1,sMaxY=y0>y1?y0:y1;
        for(let i=0;i<M.cover.length;i++){
          const c=M.cover[i];
          const blocks=SKGeo.coverBlocksBullet?SKGeo.coverBlocksBullet(c):(isSolidCover(c)&&!!_coverMetaOf(c.kind).blocksBullet);
          if(!blocks)continue;
          if(c.w>0&&c.h>0&&(c.x>sMaxX||c.x+c.w<sMinX||c.y>sMaxY||c.y+c.h<sMinY))continue;
          if(Array.isArray(c.poly)&&c.poly.length>=3&&SKGeo.segHitsPoly){
            if(SKGeo.segHitsPoly(x0,y0,x1,y1,c.poly))return true;
            continue;
          }
          if(segHitsAABB(x0,y0,x1,y1,c.x,c.y,c.x+c.w,c.y+c.h))return true;
        }
      }
      const cc=global.SKCorridorCover;
      if(cc&&typeof cc.anySegHits==='function'){
        if(cc.anySegHits(x0,y0,x1,y1,0))return true;
      }else{
        const cw=getCorridorWalls();
        for(let i=0;i<cw.length;i++){
          const c=cw[i];
          if(!c||!(c.w>0)||!(c.h>0))continue;
          if(segHitsAABB(x0,y0,x1,y1,c.x,c.y,c.x+c.w,c.y+c.h))return true;
        }
      }
      return false;
    }
    global.SKCoverBlocksRay = coverBlocksRay;
    function free(x,y){
      if(!_geoFree(x,y))return false;
      if(!_hasCorrWalls)return true;
      const cc=global.SKCorridorCover;
      if(cc&&typeof cc.pointBlocked==='function')return !cc.pointBlocked(x,y,CORR_PAD);
      const cw=getCorridorWalls();
      const hasOBBPoint=!!(cc&&typeof cc.pointInWall==='function');
      for(let i=0;i<cw.length;i++){
        const c=cw[i];
        if(!c)continue;
        if(hasOBBPoint){
          if(cc.pointInWall(c,x,y,CORR_PAD))return false;
        }else{
          if(x>c.x-CORR_PAD&&x<c.x+c.w+CORR_PAD&&y>c.y-CORR_PAD&&y<c.y+c.h+CORR_PAD)return false;
        }
      }
      return true;
    }
    function nearestFree(x,y){
      if(!_hasCorrWalls)return _geoNearestFree(x,y);
      if(free(x,y))return [x,y];
      for(let r=1;r<=8;r++)for(let a=0;a<16;a++){
        const t=a/16*Math.PI*2, nx=x+Math.cos(t)*r*GS, ny=y+Math.sin(t)*r*GS;
        if(free(nx,ny))return [nx,ny];
      }
      return [x,y];
    }
    function pathClear(x1,y1,x2,y2){
      if(!_hasCorrWalls)return _geoPathClear(x1,y1,x2,y2);
      const d=Math.hypot(x2-x1,y2-y1), n=Math.max(2,Math.ceil(d/0.12));
      const px=d?-(y2-y1)/d*0.16:0, py=d?(x2-x1)/d*0.16:0;
      const ff=(SKGeo&&SKGeo.fineFree)?SKGeo.fineFree:free;
      for(let i=1;i<n;i++){
        const t=i/n, x=x1+(x2-x1)*t, y=y1+(y2-y1)*t;
        if(!ff(x,y)||!ff(x+px,y+py)||!ff(x-px,y-py))return false;
      }
      return true;
    }
    function smoothPath(out){
      if(!_hasCorrWalls)return _geoSmoothPath(out);
      if(!out||out.length<3)return out;
      const res=[out[0]]; let i=0;
      while(i<out.length-1){
        let j=out.length-1;
        for(;j>i+1;j--) if(pathClear(out[i][0],out[i][1],out[j][0],out[j][1]))break;
        res.push(out[j]); i=j;
      }
      return res;
    }
    const _dynN=GW*GH;
    const _dynG=new Float32Array(_dynN);
    const _dynF=new Float32Array(_dynN);
    const _dynPrev=new Int32Array(_dynN);
    const _dynSeen=new Uint32Array(_dynN);
    const _dynClosed=new Uint32Array(_dynN);
    const _dynHeap=new Int32Array(_dynN+1);
    let _dynStamp=0;
    function _pathHitsCorridorWalls(pts){
      if(!pts||!pts.length)return false;
      const cw=getCorridorWalls();
      if(!cw.length)return false;
      const cc=global.SKCorridorCover;
      const hasOBBPoint=!!(cc&&typeof cc.pointInWall==='function');
      const hasPointBlocked=!!(cc&&typeof cc.pointBlocked==='function');
      const hasOBBSeg=!!(cc&&typeof cc.anySegHits==='function');
      for(let k=0;k<pts.length;k++){
        const p=pts[k];
        if(hasPointBlocked){ if(cc.pointBlocked(p[0],p[1],CORR_PAD))return true; continue; }
        for(let i=0;i<cw.length;i++){
          const c=cw[i];
          if(hasOBBPoint){
            if(cc.pointInWall(c,p[0],p[1],CORR_PAD))return true;
          }else{
            if(p[0]>c.x-CORR_PAD&&p[0]<c.x+c.w+CORR_PAD&&p[1]>c.y-CORR_PAD&&p[1]<c.y+c.h+CORR_PAD)return true;
          }
        }
        if(k>0){
          const prev=pts[k-1];
          if(hasOBBSeg){
            if(cc.anySegHits(prev[0],prev[1],p[0],p[1],CORR_PAD))return true;
          }else{
            for(let i=0;i<cw.length;i++){
              const c=cw[i];
              if(segHitsAABB(prev[0],prev[1],p[0],p[1],c.x-CORR_PAD,c.y-CORR_PAD,c.x+c.w+CORR_PAD,c.y+c.h+CORR_PAD))return true;
            }
          }
        }
      }
      return false;
    }
    const _astarCache=new Map();
    let _astarCacheCw=null, _astarCacheSeed=-999, _astarCacheMap=null;
    function _astarCacheSync(){
      const cc=global.SKCorridorCover;
      const cw=(cc&&typeof cc.getWalls==='function')?cc.getWalls():null;
      const seed=(cc&&typeof cc.getSeed==='function')?cc.getSeed():0;
      if(cw!==_astarCacheCw||seed!==_astarCacheSeed||M!==_astarCacheMap){
        _astarCache.clear(); _astarCacheCw=cw; _astarCacheSeed=seed; _astarCacheMap=M;
      }
    }
    function astar(sx,sy,tx,ty){
      if(!_hasCorrWalls)return _geoAstar(sx,sy,tx,ty);
      _astarCacheSync();
      const s0x=Math.floor(sx/GS), s0y=Math.floor(sy/GS), t0x=Math.floor(tx/GS), t0y=Math.floor(ty/GS);
      const key=(s0y*GW+s0x)*4194304+(t0y*GW+t0x);
      const hit=_astarCache.get(key);
      if(hit){
        _astarCache.delete(key); _astarCache.set(key,hit);
        const out=new Array(hit.length);
        for(let i=0;i<hit.length;i++)out[i]=[hit[i][0],hit[i][1]];
        return out;
      }
      const res=_astarRaw(sx,sy,tx,ty);
      if(res&&res.length){
        _astarCache.set(key,res.map(p=>[p[0],p[1]]));
        while(_astarCache.size>512)_astarCache.delete(_astarCache.keys().next().value);
      }
      return res;
    }
    function _astarRaw(sx,sy,tx,ty){
      if(!_hasCorrWalls)return _geoAstar(sx,sy,tx,ty);
      const fast=_geoAstar(sx,sy,tx,ty);
      if(fast&&!_pathHitsCorridorWalls([[sx,sy]].concat(fast)))return fast;
      const s=nearestFree(sx,sy), t=nearestFree(tx,ty);
      const s0x=Math.floor(s[0]/GS), s0y=Math.floor(s[1]/GS), t0x=Math.floor(t[0]/GS), t0y=Math.floor(t[1]/GS);
      if(s0x<0||s0y<0||s0x>=GW||s0y>=GH||t0x<0||t0y<0||t0x>=GW||t0y>=GH)return null;
      if(s0x===t0x&&s0y===t0y)return [[t[0],t[1]]];
      const gS=s0y*GW+s0x, gT=t0y*GW+t0x;
      const cellFree=(cx,cy)=>{
        const ni=cy*GW+cx;
        if(_corrBlockMask[ni])return false;
        return _geoFree((cx+0.5)*GS,(cy+0.5)*GS);
      };
      if(!cellFree(s0x,s0y)||!cellFree(t0x,t0y))return null;
      _dynStamp=(_dynStamp+1)|0;
      if(_dynStamp===0){_dynSeen.fill(0);_dynClosed.fill(0);_dynStamp=1;}
      const st=_dynStamp;
      const g=_dynG, f=_dynF, prev=_dynPrev, seen=_dynSeen, closed=_dynClosed, heap=_dynHeap;
      let hLen=0;
      const hPush=(node)=>{
        let i=++hLen; const fn=f[node];
        while(i>1){const p=i>>1, pn=heap[p]; if(f[pn]<=fn)break; heap[i]=pn; i=p;}
        heap[i]=node;
      };
      const hPop=()=>{
        const top=heap[1], last=heap[hLen--];
        if(hLen>0){
          let i=1; const fl=f[last];
          while(true){
            let l=i<<1; if(l>hLen)break;
            let best=l, bf=f[heap[l]]; const r=l+1;
            if(r<=hLen&&f[heap[r]]<bf){best=r;bf=f[heap[r]];}
            if(fl<=bf)break;
            heap[i]=heap[best]; i=best;
          }
          heap[i]=last;
        }
        return top;
      };
      seen[gS]=st; g[gS]=0; f[gS]=Math.hypot(s0x-t0x,s0y-t0y); prev[gS]=-1;
      hPush(gS);
      let guard=0;
      while(hLen>0&&guard++<40000){
        const cur=hPop();
        if(closed[cur]===st)continue;
        closed[cur]=st;
        if(cur===gT)break;
        const cx=cur%GW, cy=(cur/GW)|0, gc=g[cur];
        for(let dy=-1;dy<=1;dy++){
          const ny=cy+dy; if(ny<0||ny>=GH)continue;
          const row=ny*GW;
          for(let dx=-1;dx<=1;dx++){
            if(!dx&&!dy)continue;
            const nx=cx+dx; if(nx<0||nx>=GW)continue;
            const ni=row+nx;
            if(closed[ni]===st||!cellFree(nx,ny))continue;
            if(dx&&dy&&(!cellFree(nx,cy)||!cellFree(cx,ny)))continue;
            const ng=gc+(dx&&dy?1.414:1);
            if(seen[ni]!==st||ng<g[ni]-1e-6){
              seen[ni]=st; g[ni]=ng;
              f[ni]=ng+Math.hypot(nx-t0x,ny-t0y);
              prev[ni]=cur;
              hPush(ni);
            }
          }
        }
      }
      if(seen[gT]!==st||prev[gT]<0)return null;
      const out=[]; let c=gT, gr=0;
      while(c!==-1&&c!==gS&&gr++<_dynN){
        out.push([(c%GW+0.5)*GS,(((c/GW)|0)+0.5)*GS]);
        c=prev[c];
      }
      if(c!==gS)return null;
      out.reverse(); out.push(t);
      return smoothPath(out);
    }
    function los(x1,y1,x2,y2){
      if(!_geoLos(x1,y1,x2,y2))return false;
      if(_hasCorrWalls){
        const cc=global.SKCorridorCover;
        if(cc&&typeof cc.anySegHits==='function'){
          if(cc.anySegHits(x1,y1,x2,y2,0))return false;
        }else{
          const cw=getCorridorWalls();
          for(let i=0;i<cw.length;i++){
            const c=cw[i];
            if(!c||!(c.w>0)||!(c.h>0))continue;
            if(segHitsAABB(x1,y1,x2,y2,c.x,c.y,c.x+c.w,c.y+c.h))return false;
          }
        }
      }
      return true;
    }
    function smokeBlocksWithCover(ox,oy,x,y){
      const clouds=G&&G.smokeClouds;
      if(!clouds||!clouds.length)return false;
      const dx=x-ox, dy=y-oy, l2=dx*dx+dy*dy;
      const closeR=(global.SKCognition&&global.SKCognition.smokeCloseR)?global.SKCognition.smokeCloseR():1.35;
      if(l2<=closeR*closeR)return false;
      for(let ci=0;ci<clouds.length;ci++){
        const cl=clouds[ci];
        if(!cl||!cl.active)continue;
        const cr=(cl.r||2.4)*0.88;
        const ct=Math.max(0,Math.min(1,((cl.x-ox)*dx+(cl.y-oy)*dy)/l2));
        const px=ox+ct*dx, py=oy+ct*dy;
        const cpx=px-cl.x, cpy=py-cl.y;
        if(cpx*cpx+cpy*cpy<cr*cr){
          if(coverBlocksRay(cl.x,cl.y,px,py))continue;
          if(!losWalls(cl.x,cl.y,px,py))continue;
          return true;
        }
      }
      return false;
    }
    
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
    /* 机器人规则数值唯一真源：js/engine/bots.js#SKBots.CONST */
    const {
      SEC_RANGE, SEC_ARC, DETAIN_TIME, SEC_USES_MAX,
      MEDBOT_CHARGES, MEDBOT_HEAL_TIME, MEDBOT_COOLDOWN, MEDBOT_TOUCH_R, MEDBOT_R,
    } = global.SKBots.CONST;
    /* 席位名生成：常规 15 席，对称竞技对抗模式（热点/爆破）严格按 teamSize*2（如 7v7=14 席）无第 15 人占位。
       meIdx < 0 = 旁观局（没有玩家席位），全员 AI。 */
    function buildSeatNames(roster, meIdx, count){
      const total=Math.max(2,Math.min(NAMES.length,count||NAMES.length));
      const meName=String((roster&&roster.me)||NAMES[0]).trim().slice(0,12)||NAMES[0];
      const ai=[];
      const add=n=>{
        n=String(n==null?'':n).trim().slice(0,12);
        if(n&&n!==meName&&ai.indexOf(n)<0)ai.push(n);
      };
      ((roster&&Array.isArray(roster.ai))?roster.ai:NAMES.slice(1)).forEach(add);
      NAMES.forEach(n=>{if(n!==meName)add(n);});
      ((global.SKNames&&global.SKNames.EXTRA)||[]).forEach(add);
      const out=new Array(total);
      if(meIdx>=0&&meIdx<total)out[meIdx]=meName;
      let k=0;
      for(let i=0;i<out.length;i++){
        if(i===meIdx)continue;
        out[i]=ai[k++]||('席位'+(i+1));
      }
      return out;
    }
    function newGame(){
      const keepDev=G?!!G.dev:DEV0;
      clearMeetingTimer();
      stopChatter();
      if(global.SKCorridorCover&&typeof global.SKCorridorCover.generate==='function'){
        global.SKCorridorCover.generate(M);
      }
      rebuildCorridorWalkMask();
      document.getElementById('meet').classList.add('hide');
      /* 模板选择记忆挂在 DOM 上，会跨局存活；新局必须清掉，否则上一局选中的
         对象会被当成"本场已选"，占位与「先选对象」保护都失效。 */
      const tplSel=document.getElementById('m-tpl-target');
      if(tplSel)tplSel.__meetSeq=-1;
      /* 席位随机（2026-11-05）：玩家不再固定 01。?test 固定 0，保证门禁夹具稳定；
         对称竞技对抗模式（热点争夺 / 爆破）严格按 teamSize*2 建席（5v5=10 / 6v6=12 / 7v7=14），彻底移除第 15 人占位。 */
      const _isTutEarly=String(ROLE_WANT||'').startsWith('tutorial');
      const _isExtEarly=!!(global.SKModes&&global.SKModes.has(GAME_MODE)&&!_isTutEarly);
      const _symCfgEarly=_isExtEarly?_resolveExtCfg(GAME_MODE):null;
      const _isSymTeam=!!(_symCfgEarly&&Array.isArray(_symCfgEarly.teamSizeOptions)&&_symCfgEarly.teamSizeOptions.length);
      const seatCount=_isSymTeam?Math.max(4,Math.min(NAMES.length,((_symCfgEarly.teamSize||7)*2))):NAMES.length;
      const roster=ROSTER_FORCE||(TEST?null:ROLE_ROSTER);
      const meIdx=ROLE_WANT==='spect'?-1:(SEAT_FORCE!=null?Math.min(SEAT_FORCE,seatCount-1):
        ((TEST&&!TEST_SEAT_RANDOM)?0:Math.floor(Math.random()*seatCount)));
      const seatNames=buildSeatNames(roster,meIdx,seatCount);
      const MODE=(SKSanity.MODE&&SKSanity.MODE[GAME_MODE])||{aliens:4,matesKnown:false};
      const N_ALIEN=Math.min(MODE.aliens||4,Math.max(1,seatCount-1));
      const aliens=new Set();
      if((ROLE_WANT==='alien'||ROLE_WANT==='tutorial_alien'||ROLE_WANT==='tutorial_medbot'||ROLE_WANT==='tutorial_secbot')&&meIdx>=0)aliens.add(meIdx);
      if(ROLE_WANT==='spect'){
        while(aliens.size<N_ALIEN)aliens.add(1+Math.floor(Math.random()*(seatCount-1)));
      }else{
        const avoid=(ROLE_WANT==='human'||ROLE_WANT==='design'||ROLE_WANT==='tutorial'||ROLE_WANT==='tutorial_human'||ROLE_WANT==='tutorial_selfrevive'||ROLE_WANT==='tutorial_ghost')?meIdx:-1;
        while(aliens.size<N_ALIEN){
          const i=Math.floor(Math.random()*seatCount);
          if(i===avoid)continue;
          aliens.add(i);
        }
      }
      const pts=M.points.map((p,i)=>i);
      const hardPts=pts.filter(i=>M.points[i].kind==='hard');
      const normalPts=pts.filter(i=>M.points[i].kind==='normal');
      /* Map 2 已移除任务点系统（points 为空）：不再派发 undefined 任务索引 */
      const makeTaskList=()=>hardPts.length?[hardPts[Math.floor(Math.random()*hardPts.length)]].concat(shuffle(normalPts.slice()).slice(0,3)):[];
      const agents=seatNames.map((n,i)=>({
        i,name:n,alien:aliens.has(i),x:0,y:0,path:null,sp:0,
        /* 性格轴（局内固定）：激进更敢出刀/开枪/投票，谨慎更爱弃权，社交更爱辩护跟票，
           好奇更爱搜尸。系数一律走 SKTrait.C，业务代码不写魔法数。
           异形天生偏激进（aggr 保底 60）：它们没有投票压力，胆量就是生存方式；
           不补偿的话性格化之后异形会被人类的「敢投票」打到 26% 胜率（实测）。 */
        trait:(()=>{const t=SKTrait.roll();if(aliens.has(i))t.aggr=Math.max(t.aggr,60);return t;})(),
        alive:true,downed:false,downAt:0,downSeq:0,reported:false,reportNight:0,reportSeq:-1,
        detained:false,detainedT:0,
        tasks:makeTaskList(),
        tIdx:0,doing:0,progress:0,qual:0,qualPending:0,_q3:false,_q5:false,bullet:0,medkit:0,
        knife:1,think:0,target:null,_tgtPos:null,_stalkPos:null,
        /* 幽灵 / 尸体 / 拖拽 / 搜查 */
        /* talkN：实际说出口的台词数（可观察的行为史，不是性格轴） */
        talkN:0,
        ghost:false,ghostPts:0,deathCause:null,deathAt:0,deathRoom:null,deathX:null,deathY:null,
        killedBy:null,bodyX:null,bodyY:null,bodyGone:false,bodyMoved:false,
        downX:null,downY:null,downRoom:null,woundCause:null,draggedBy:null,searched:false,
        drag:null,redT:0,rushT:0,pipeRushT:0,stunT:0,knifeCD:0,_dragSnd:0,_dragAiT:0,_hideSpot:null,_hideRoom:null,_hideCD:0,_hides:0,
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
        _hitFlashT:0,_hpHitT:0,_knockVx:0,_knockVy:0,_knockT:0,_knockDownT:0,_knockDownDur:0.36,_fallDir:1,_landFxDone:false,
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
      /* 旁观局没有玩家席位，G.me 只是历史占位（0 号），不参与发言/投票。 */
      const me=agents[meIdx<0?0:meIdx];
      // 出生：15 人全部在中央会议室，异形混在人群里
      const br=roomByTag('bridge');
      placeInBridge(br,agents,me);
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
      const isTut=String(ROLE_WANT||'').startsWith('tutorial');
      const isExt=!!(global.SKModes&&global.SKModes.has(GAME_MODE)&&!isTut);
      const extImpl=isExt?global.SKModes.get(GAME_MODE):null;
      const extCfg=isExt?((SKSanity.MODES_EXT&&SKSanity.MODES_EXT[GAME_MODE])||{}):null;
      const extVis=isExt?((MODE_OPTS_WANT&&MODE_OPTS_WANT.vis!=null)?Number(MODE_OPTS_WANT.vis):(extCfg.visDefault!=null?extCfg.visDefault:1)):0;
      const isBrawl=((GAME_MODE==='brawl'||GAME_MODE==='bio')&&!isTut);
      const isBio=(GAME_MODE==='bio'&&!isTut);
      const isBrawlEndless=(isBrawl&&BRAWL_DUR_WANT===0);
      const brawlDur=isBrawlEndless?0:(BRAWL_DUR_WANT||90);
      const BRW=SKSanity.BRAWL||{dur:90,bulletStart:2,bulletMax:2,bulletRegenSec:3,alienRespawnSec:5};
      const BIOC=SKSanity.BIO||{infectDelaySec:10,infectStartR:2.2,bulletStart:1,bulletMaxBase:1,bulletRegenBaseSec:10};
      const tutTrack=ROLE_WANT==='tutorial_alien'?'alien'
        :(ROLE_WANT==='tutorial_medbot'?'alien_medbot'
        :(ROLE_WANT==='tutorial_secbot'?'alien_secbot'
        :(ROLE_WANT==='tutorial_selfrevive'?'self_revive'
        :(ROLE_WANT==='tutorial_ghost'?'ghost':'human'))));
      if(isTut){
        me.alien=(tutTrack==='alien'); me.knife=(tutTrack==='alien'?1:0);
        me.qualPending=(tutTrack==='human'?1:0); me.qual=0; me.medkit=0; me.bullet=0;
        const spots=bridgeSpawnSpots(br,5);
        if(spots[0]){me.x=spots[0][0];me.y=spots[0][1];}
        me.tasks=[];me.tIdx=0;
        let kept=0;
        for(let i=0;i<agents.length;i++){
          const ag=agents[i];
          if(ag===me)continue;
          if(kept<4){
            kept++;
            ag.alien=false;ag.alive=true;ag.downed=false;ag.exiled=false;ag.knife=0;
            const sp=spots[kept]||[me.x+1.5,me.y];
            ag.x=sp[0];ag.y=sp[1];
          }else{
            ag.alive=false;ag.exiled=true;ag.downed=false;ag.ghost=false;
          }
        }
      }
      const bioZeroSet=new Set();
      if(isBio){
        const zPool=agents.slice();
        for(const ag of zPool){ if(ag.alien)bioZeroSet.add(ag.i); }
        while(bioZeroSet.size<3){
          const pick=zPool[Math.floor(Math.random()*zPool.length)];
          if(pick===me&&ROLE_WANT==='human')continue;
          bioZeroSet.add(pick.i);
        }
        const allRooms=M.rooms.slice();
        let rIdx=0;
        for(const ag of agents){
          const rm=allRooms[rIdx%allRooms.length];
          const sp=randIn(rm);
          ag.x=sp[0];ag.y=sp[1];rIdx++;
          ag.alien=false;ag.knife=0;ag.knifeCD=0;
          ag.tasks=[];ag.tIdx=0;ag.qual=0;ag.qualPending=0;ag.medkit=0;
          ag.bullet=BIOC.bulletStart!=null?BIOC.bulletStart:1;
          ag._brawlBulletT=BIOC.bulletRegenBaseSec||10;
          ag._brawlRevivesLeft=0;ag._brawlRespawnT=null;ag._brawlRespawnPt=null;
          ag._brawlKillProg=0;ag._brawlInvulnT=0;ag._brawlAimT=0;ag._brawlAimTgt=null;
          ag._brawlEvo=0;ag._brawlEvoT1=false;ag._brawlEvoDone=false;ag._brawlHp=(BIOC.hpBase||100);ag._brawlHpMax=(BIOC.hpBase||100);
          ag._brawlSupplyCD=0;ag._brawlShield=0;ag._brawlSwingCD=0;ag._brawlThrowCD=0;
          ag._knifeCharge=null;ag._brawlDashCD=0;ag._brawlDashT=0;
          ag._brawlUlt=false;ag._brawlUltSlashCD=0;ag._brawlBurst=null;ag._brawlBurstCD=0;ag._brawlBioSpeed=false;
        }
      }else if(isBrawl){
        const brSpots=bridgeSpawnSpots(br,3);
        const otherRooms=M.rooms.filter(r=>!isRoomTag(r,'bridge'));
        let hIdx=0,aIdx=0;
        for(const ag of agents){
          ag.tasks=[];ag.tIdx=0;ag.qual=0;ag.qualPending=0;ag.medkit=0;
          if(!ag.alien){
            const sp=brSpots[hIdx]||randIn(br);
            ag.x=sp[0];ag.y=sp[1];
            ag.bullet=BRW.bulletStart||2;
            ag._brawlBulletT=BRW.bulletRegenSec||3;
            ag.medkit=BRW.medStart!=null?BRW.medStart:1;
            ag._brawlMedT=BRW.medRegenSec||20;
            ag._brawlRevivesLeft=1;
            ag._brawlKillProg=0;ag._brawlInvulnT=0;ag._brawlAimT=0;ag._brawlAimTgt=null;
            ag._brawlEvo=0;ag._brawlEvoT1=false;ag._brawlEvoDone=false;ag._brawlHp=(BRW.hpBase||100);ag._brawlHpMax=(BRW.hpBase||100);
            ag._brawlRespawnT=null;ag._brawlSupplyCD=0;
            ag.knife=0;
            hIdx++;
          }else{
            const rm=otherRooms[aIdx%otherRooms.length];
            const sp=randIn(rm);
            ag.x=sp[0];ag.y=sp[1];
            ag.bullet=0;ag.knife=1;ag.knifeCD=0;
            ag._brawlRespawnT=null;ag._brawlRespawnPt=null;ag._brawlThrowCD=0;ag._knifeCharge=null;
            ag._brawlEvo=0;ag._brawlShield=0;ag._brawlSwingCD=0;ag._brawlSupplyCD=0;
            ag._brawlHp=(BRW.hpBase||100);ag._brawlHpMax=(BRW.hpBase||100);
            ag._brawlDashCD=0;ag._brawlDashT=0;
            aIdx++;
          }
        }
        for(const ag of agents){
          for(const bg of agents){
            if(ag!==bg&&ag.mind&&ag.mind.known)ag.mind.known[bg.i]=bg.alien?-999:999;
          }
        }
      }
      G={agents,me,mode:GAME_MODE,collisionDebug:COLLISION_DEBUG,leader,leaderCharisma,night:1,t:NIGHT,prog:0,over:null,overWhy:'',meet:null,
         priorT:null,priorTPrev:null,
         /* pointDone：任务点 → 最近一次被完成的模拟时刻。异形"假装做任务"要避开
            已经被人做过的点（重复劳动本身就是破绽，见 SKSanity.DISGUISE.risk.donePoint）。 */
         pointDone:{}, terminator:false, revealAll:isBrawl,
         extMode:isExt?GAME_MODE:null, ffaMode:false, modeState:{}, extVis:extVis,
         brawlMode:isBrawl, bioMode:isBio, brawlFog:(isBrawl&&BRAWL_FOG_WANT>=1), brawlVis:(isBrawl?BRAWL_FOG_WANT:0), brawlBlackout:(isBrawl&&BRAWL_FOG_WANT===2), bioInfected:!isBio, bioInfectT:isBio?(BIOC.infectDelaySec||10):0, bioZeroSet:isBio?Array.from(bioZeroSet):[], bioUltShown:false,
         brawlEndless:isBrawlEndless, brawlDur:brawlDur, brawlT:isBrawlEndless?0:brawlDur, brawlKills:0, brawlLostHumans:0, brawlFrenzy:false, thrownKnives:[], _wPress:null,
         brawlSupplies:isBrawl?brawlSupplyTopUp([],BRW.supplyTotal||12,BRW.supplyEvoDefault||1):[], brawlSupplyT:BRW.supplyIntervalSec||15, brawlElapsed:0,
         brawlAmmoPacks:[],   /* 人类守卫核心：击杀内鬼原地掉落的子弹包（brawl-bio#brawlDropAmmoPack / brawlTick 拾取） */
         /* 本局台词去重（pickLine 用）：键是模板，值是说过几次 */
         lineUsed:{},
         lit:{},litBase:{},roomOut:{},blackout:false,vis:null,fogOn:isExt?(extVis>=1):(!isBrawl||BRAWL_FOG_WANT>=1),camMode:'follow',fx:[],decals:[],coverBlocksRay,dmgPopups:[],_hitDirAlert:null,_wallHitSndAt:0,waves:[],clickFx:null,lightState:(isExt&&(extCfg.forceBlackout||extVis===2))?2:((isBrawl&&BRAWL_FOG_WANT===2)?2:0),
         corrLit:true,paused:false,pauseAt:0,pauseMeet:false,taskKey:'',camView:false,pipePick:null,powerFixed:false,
         secbotUsed:false,secbotUses:0,secbotDead:(isBrawl||isExt),medbotUsed:false,medbotDead:(isBrawl||isExt),medbotT:0,medbotCD:0,secbotT:0,
         medbotTarget:null,supplyCD:{ammo:0,med:0},
         medbotLeft:MEDBOT_CHARGES,botHp:{secbot:(SKSanity.BOT&&SKSanity.BOT.secbotHp)||1,medbot:(SKSanity.BOT&&SKSanity.BOT.medbotHp)||1},botProtected:null,secCatch:null,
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
         tutorialMode:isTut,
         tutorialTrack:tutTrack,
         tutOpenRooms:null,tutLockedDoors:null,tutPipeRooms:null,tutStage:0,
         events:[],frames:[],playT:0,_frameAcc:0,
        /* 局内统计（2026-10-31）：医疗无人机救治 / 医疗包施救 / 幽灵任务。
           只累加、不参与任何判定，供结束页与复盘报告读取。 */
        stats:{medbotRevives:0,medkitRevives:0,ghostTasks:0},
         inv:{runs:0,checks:0,fails:[],warned:{},lastTag:''},devAt:0,prepT:0};
      /* 所有模式通用开局准备期（2026-12-24）：默认 3s；热点模式由 control 自己的 openT 计时，不叠加；
         设计者 / 新手训练 / 旁观局不演准备期；经典/三人组在 ?test 门禁夹具里跳过
         （test-v3 大量真实时间窗用例在开局 0~3s 验幽灵移动/出刀收尾/红身衰减/报告尸体），
         实际对局（含开局会议延迟 3s 再弹）照常准备。无头仿真在 update 首帧清零跳过。 */
      (function(){
        const gp=(SKSanity&&SKSanity.GAME_PREP&&SKSanity.GAME_PREP.sec!=null)?Number(SKSanity.GAME_PREP.sec):3.0;
        const skip=G.designMode||G.tutorialMode||G.spectMode||G.extMode==='control'||G.extMode==='demolition'||(TEST&&!G.extMode&&!G.brawlMode);
        G.prepT=(!(gp>0)||skip)?0:gp;
      })();
      G.aimX=me.x+1; G.aimY=me.y;
      G.corrCoverSeed=(global.SKCorridorCover&&typeof global.SKCorridorCover.getSeed==='function')?global.SKCorridorCover.getSeed():null;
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
        const p=(br&&bridgeSpawnSpots(br,1)[0])||randIn(br);
        me.x=p[0]; me.y=p[1]; me.path=null; me.moving=false;
        /* 默认铺满全船（与旁观/DEV 的「全知总览」同一镜头）：设计者是来验整张地图的，
           21 米跟随近景一屏只装得下 1/5 船宽。C 仍可切回跟随近景。
           newGame 尾部本来不 resize，这里设完 camMode 必须补一次，否则 VIEW 不更新。 */
        G.camMode='map';
        resize();
      }
      resetBots();
      G.doors=buildDoors();
      /* 2026-11-01：不再指定拉闸手 —— 拉闸/破坏由异形行为效用表（alienPlan）决定，
         谁顺路谁价值高谁做。专属角色全部取消。 */
      refreshLight();
      if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){
        G._fireHeld=false;
        G._econTickSeq=0;
        G._lastRifleShotSfxMs=0;
        for(const ag of G.agents){
          if(G.brawlMode&&!G.bioMode&&ag.alien)continue;
          SKWeaponEcon.initAgent(G,ag,{resetCredits:true});
        }
      }
      if(G.extMode&&extImpl&&extImpl.init){
        extImpl.init(_extCtx(),MODE_OPTS_WANT||{});
      }
      document.getElementById('end').classList.add('hide');
      document.getElementById('body').classList.add('hide');
      document.getElementById('cam').classList.add('hide');
      document.getElementById('pipe').classList.add('hide');
      document.getElementById('sabot').classList.add('hide');
      document.getElementById('wheel').classList.add('hide');
      document.getElementById('dragtag').classList.add('hide');
      const pe=document.getElementById('pause'); if(pe)pe.classList.add('hide');
      try{const s=JSON.parse(localStorage.getItem('sk.settings.v1')||'{}'); if(typeof s.spectDev==='boolean')G.spectDev=s.spectDev;}catch(_){}
      syncDevUi();
      /* 设计者局连相位时钟都不建：夜钟不走是模式定义的一部分，
         不留一个"建了但不用"的 phase 给暂停补偿/门禁去猜。 */
      if(G.designMode||G.tutorialMode){
        G.t=NIGHT;
      }else if(G.brawlMode){
        G.t=G.brawlT||0;
        G.phase=SKClock.newPhase('night',performance.now(),(G.brawlEndless?9999:(G.brawlDur||90))*1000);
        if(!G.simMode){
          const fogTag=G.brawlBlackout?' · 迷雾版（全船断电）':(G.brawlFog?' · 正常版':' · 明亮版');
          if(G.bioMode)banner('生化模式'+fogTag+' · 10 秒后爆发 3 名初始僵尸（'+(G.brawlEndless?'无尽守卫':('存活 '+(G.brawlDur||120)+' 秒即胜'))+'）',4.5);
          else banner(G.brawlEndless?('人类守卫核心'+fogTag+' · 无尽守卫（竭力存活，击倒内鬼进化 +1）'):('人类守卫核心'+fogTag+' · 人类存活 '+(G.brawlDur||90)+' 秒即胜（内鬼无限复活/1s1刀）'),4.5);
        }
      }else if(G.extMode&&extImpl&&extImpl.noMeeting!==false){
        G.t=(extCfg&&extCfg.durSec)||150;
        G.phase=SKClock.newPhase('night',performance.now(),G.t*1000);
      }else if(TEST){
        G.t=NIGHT;
        G.phase=SKClock.newPhase('night',performance.now(),NIGHT*1000);
      }else if(G.prepT>0){
        /* 有开局准备期：不抢跑开局会议，等准备期结束那一帧在 update 里打开（避免墙钟与定步长误差） */
        G.pendingPreMeet=true;
      }else setTimeout(()=>openMeeting('pre',null,null),60);
      if(global.SKTutorial&&global.SKTutorial.onGameStart)global.SKTutorial.onGameStart(G);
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
    function _extImpl(){ return (G&&G.extMode&&global.SKModes)?global.SKModes.get(G.extMode):null; }
    /* 竞技模式单位受击通知（子弹 / 刀 / 手雷爆炸统一入口）：
       供模式把"谁打了谁、来向角"转成受袭线索（JS/ADS 受击还击与护卫还击），不改动伤害结算。 */
    function notifyExtHit(victim,attacker,cause,ang){
      if(!G||!G.extMode||!victim||!attacker||victim===attacker)return;
      const mi=_extImpl();
      if(!mi||typeof mi.onUnitDamaged!=='function')return;
      try{ mi.onUnitDamaged(_extCtx(),victim,attacker,cause||'bullet',Number.isFinite(ang)?ang:0); }catch(_){}
    }
    /* 开局准备期（所有模式默认 3s；热点模式走 control 自己的 openT）：全体原地待命，禁止移动/开枪/投掷/交互 */
    function _ctrlPrepActive(){
      if(!G) return false;
      if(G.prepT>0) return true;
      if(G.extMode==='control'&&G.modeState&&(G.modeState.openT||0)>0) return true;
      return !!(G.extMode==='demolition'&&G.modeState&&G.modeState.phase==='prep');
    }
    const ECOSYS_GLASS_BOUNDS={x0:22.5,x1:45.5,y0:46.5,y1:62.5};
    function isEcosysGlassPoint(x,y){
      return x>=ECOSYS_GLASS_BOUNDS.x0&&x<=ECOSYS_GLASS_BOUNDS.x1&&
             y>=ECOSYS_GLASS_BOUNDS.y0&&y<=ECOSYS_GLASS_BOUNDS.y1;
    }
    function raySegIntersect(ox,oy,dx,dy,x1,y1,x2,y2,maxT){
      const sx=x2-x1, sy=y2-y1;
      const den=dx*sy-dy*sx;
      if(Math.abs(den)<1e-8)return null;
      const t=((x1-ox)*sy-(y1-oy)*sx)/den;
      const u=((x1-ox)*dy-(y1-oy)*dx)/den;
      if(t>=-0.04&&t<=maxT&&u>=-1e-4&&u<=1+1e-4){
        const slen=Math.hypot(sx,sy)||1;
        let nx=-sy/slen, ny=sx/slen;
        if(nx*dx+ny*dy>0){nx=-nx;ny=-ny;}
        const tt=Math.max(0,t);
        return {t:tt,x:ox+dx*tt,y:oy+dy*tt,nx,ny};
      }
      return null;
    }
    function resolveImpactMaterial(ox,oy,nx,ny,ang){
      const a=Number.isFinite(ang)?ang:Math.atan2(ny-oy,nx-ox);
      const dx=Math.cos(a), dy=Math.sin(a);
      const segLen=Math.hypot(nx-ox,ny-oy);
      const maxT=segLen+0.75;
      let best=null;
      const consider=(hit,mat)=>{
        if(!hit)return;
        if(!best||hit.t<best.t){
          best={t:hit.t,hx:hit.x,hy:hit.y,nx:hit.nx,ny:hit.ny,mat:mat||'steel'};
        }
      };
      if(G&&G.doors){
        for(const d of G.doors){
          const locked=!!(d.locked||(G.roomOut&&G.roomOut[d.room]>0));
          if(!locked&&d.open>DOOR_PASS)continue;
          consider(raySegIntersect(ox,oy,dx,dy,d.x1,d.y1,d.x2,d.y2,maxT),'steel');
        }
      }
      if(M&&M.cover){
        const pad=0.12;
        for(const c of M.cover){
          if(!isSolidCover(c))continue;
          const mat=COVER_MATERIAL[c.kind]||'steel';
          const x0=c.x-pad, y0=c.y-pad, x1=c.x+c.w+pad, y1=c.y+c.h+pad;
          consider(raySegIntersect(ox,oy,dx,dy,x0,y0,x1,y0,maxT),mat);
          consider(raySegIntersect(ox,oy,dx,dy,x1,y0,x1,y1,maxT),mat);
          consider(raySegIntersect(ox,oy,dx,dy,x1,y1,x0,y1,maxT),mat);
          consider(raySegIntersect(ox,oy,dx,dy,x0,y1,x0,y0,maxT),mat);
        }
      }
      const corrWalls=getCorridorWalls();
      if(corrWalls.length){
        const pad=CORR_PAD;
        const cc=global.SKCorridorCover;
        const hasCorners=!!(cc&&typeof cc.getCorners==='function');
        for(const c of corrWalls){
          if(!c||!(c.w>0)||!(c.h>0))continue;
          if(hasCorners){
            const pts=cc.getCorners(c,pad);
            if(pts.length===4){
              consider(raySegIntersect(ox,oy,dx,dy,pts[0][0],pts[0][1],pts[1][0],pts[1][1],maxT),'armor');
              consider(raySegIntersect(ox,oy,dx,dy,pts[1][0],pts[1][1],pts[2][0],pts[2][1],maxT),'armor');
              consider(raySegIntersect(ox,oy,dx,dy,pts[2][0],pts[2][1],pts[3][0],pts[3][1],maxT),'armor');
              consider(raySegIntersect(ox,oy,dx,dy,pts[3][0],pts[3][1],pts[0][0],pts[0][1],maxT),'armor');
              continue;
            }
          }
          const x0=c.x-pad, y0=c.y-pad, x1=c.x+c.w+pad, y1=c.y+c.h+pad;
          consider(raySegIntersect(ox,oy,dx,dy,x0,y0,x1,y0,maxT),'armor');
          consider(raySegIntersect(ox,oy,dx,dy,x1,y0,x1,y1,maxT),'armor');
          consider(raySegIntersect(ox,oy,dx,dy,x1,y1,x0,y1,maxT),'armor');
          consider(raySegIntersect(ox,oy,dx,dy,x0,y1,x0,y0,maxT),'armor');
        }
      }
      if(M&&M.walls){
        for(const w of M.walls){
          if(!Array.isArray(w)||w.length<2||!Array.isArray(w[0])||!Array.isArray(w[1]))continue;
          const hit=raySegIntersect(ox,oy,dx,dy,w[0][0],w[0][1],w[1][0],w[1][1],maxT);
          if(hit){
            consider(hit,isEcosysGlassPoint(hit.x,hit.y)?'glass':'steel');
          }
        }
      }
      if(best)return best;
      /* 边界穿透兜底：子弹步进已落入（膨胀后的）掩体内部时，前投求交会漏掉“身后”的外沿；
         此时直接按包含该点的掩体取材质，命中点取子弹最后一次在外部的位置。 */
      if(corrWalls.length){
        const pad2=0.28;
        const cc=global.SKCorridorCover;
        const hasOBBPoint=!!(cc&&typeof cc.pointInWall==='function');
        const pts=[[nx,ny],[ox,oy]];
        for(const p of pts){
          for(const c of corrWalls){
            if(!c)continue;
            const hit=hasOBBPoint
              ? cc.pointInWall(c,p[0],p[1],pad2)
              : (p[0]>=c.x-pad2&&p[0]<=c.x+c.w+pad2&&p[1]>=c.y-pad2&&p[1]<=c.y+c.h+pad2);
            if(hit){
              return {t:segLen,hx:ox,hy:oy,nx:-dx,ny:-dy,mat:'armor'};
            }
          }
        }
      }
      if(M&&M.cover){
        const pad2=0.28;
        const pts=[[nx,ny],[ox,oy]];
        for(const p of pts){
          for(const c of M.cover){
            if(!isSolidCover(c))continue;
            if(p[0]>=c.x-pad2&&p[0]<=c.x+c.w+pad2&&p[1]>=c.y-pad2&&p[1]<=c.y+c.h+pad2){
              return {t:segLen,hx:ox,hy:oy,nx:-dx,ny:-dy,mat:COVER_MATERIAL[c.kind]||'steel'};
            }
          }
        }
      }
      return {t:segLen,hx:ox,hy:oy,nx:-dx,ny:-dy,mat:isEcosysGlassPoint(nx,ny)?'glass':'steel'};
    }
    function pushDecal(){
      /* 禁用持久弹孔贴花：保持 G.decals 始终为空，仅保留 wallImpact 瞬时受击特效 */
      if(G)G.decals=[];
    }
    function emitWallImpact(ox,oy,nx,ny,ang){
      if(!G)return;
      const a=Number.isFinite(ang)?ang:Math.atan2(ny-oy,nx-ox);
      const res=resolveImpactMaterial(ox,oy,nx,ny,a);
      G.fx.push({type:'wallImpact',mat:res.mat,x:res.hx,y:res.hy,ang:a,nx:res.nx,ny:res.ny,t:0.34,dur:0.34});
      if(G.decals&&G.decals.length)G.decals.length=0;
      if(!G.simMode&&!SIM_RUN&&playerAudibleAt(res.hx,res.hy,12)){
        const now=performance.now();
        if(now-(G._wallHitSndAt||0)>=45){
          G._wallHitSndAt=now;
          if(SND.hit)SND.hit(SND.volAt(res.hx,res.hy,0.36,12),res.mat==='steel'||res.mat==='armor');
        }
      }
    }
    function applyKnockback(victim,ang,distTiles,durSec){
      if(!victim||!Number.isFinite(ang)||!(distTiles>0)||!(durSec>0))return;
      /* 生化三档母体：冲刺期间霸体免击退，常态受击退距离减半（50% 抗击退） */
      if(G&&G.bioMode&&victim.alien&&(victim._brawlEvo|0)>=((SKSanity.BIO&&SKSanity.BIO.zombieEvoNeed3)||8)){
        if((victim._brawlDashT||0)>0)return;
        distTiles*=0.5;
      }
      if(victim._px==null)victim._px=victim.x;
      if(victim._py==null)victim._py=victim.y;
      victim._knockVx=Math.cos(ang)*(distTiles/durSec);
      victim._knockVy=Math.sin(ang)*(distTiles/durSec);
      victim._knockT=durSec;
    }
    /* 生化三档僵尸：近战刀/飞刀每次命中回复 100 血（满血不生效、不溢出；一刀扫中多人按人数各回一次） */
    function bioZombieHitHeal(killer){
      if(!G||!G.bioMode||!killer||!killer.alien)return;
      const B=SKSanity.BIO||{};
      if((killer._brawlEvo|0)<(B.zombieEvoNeed3||8))return;
      const mx=killer._brawlHpMax||(B.hpBase||100);
      const cur=killer._brawlHp==null?mx:killer._brawlHp;
      if(cur>=mx)return;
      const heal=B.zombieEvo3HealOnHit!=null?B.zombieEvo3HealOnHit:100;
      const healGain=Math.max(0,Math.min(mx,cur+heal)-cur);
      killer._brawlHp=Math.min(mx,cur+heal);
      if(healGain>0)pushDmgPopup(killer,'+'+healGain,{color:SKPal.greenBright,dur:0.85});
      if(!G.simMode&&killer===G.me)toast('三档嗜血：命中回复 +'+healGain+'（'+Math.round(killer._brawlHp)+'/'+mx+'）');
    }
    function pushDmgPopup(target,textOrDmg,opts){
      if(!G||G.simMode||SIM_RUN||!target)return;
      if(target!==G.me&&!visibleAt(target.x,target.y))return;
      opts=opts||{};
      const txt=(opts.text!=null)?String(opts.text):(typeof textOrDmg==='number'?('-'+Math.max(1,Math.round(textOrDmg))):String(textOrDmg||''));
      if(!txt)return;
      G.dmgPopups=G.dmgPopups||[];
      const dur=opts.dur||0.78;
      G.dmgPopups.push({
        x:target.x+(Math.random()-0.5)*0.28,
        y:target.y-0.75,
        vx:(Math.random()-0.5)*0.55,
        vy:-1.65,
        text:txt,
        color:opts.color||(opts.crit?SKPal.sand:(opts.shield?SKPal.sand:SKPal.redBright)),
        scale:opts.crit?1.22:1.0,
        crit:!!opts.crit,
        isMe:target===G.me,
        t:dur,
        dur:dur
      });
      if(G.dmgPopups.length>40)G.dmgPopups.shift();
    }
    /* 回血数字特效统一入口（2026-12-31）：所有呼吸回血/光环/治疗/进化回血都走这里。
       高频 tick（控制 0.25s、医疗 0.2s、医师回血等）默认按 winSec（0.45s）聚合一次弹出 +N，
       避免数字叠满屏幕；低频/单次回血传 opts.instant=true 立即弹出。受 pushDmgPopup 可见性过滤约束。 */
    function pushHealPopup(target, amt, opts){
      if(!G||G.simMode||SIM_RUN||!target)return;
      var gain=Math.round(Number(amt)||0);
      if(gain<=0)return;
      opts=opts||{};
      var color=opts.color||SKPal.greenBright;
      var dur=opts.dur||0.78;
      if(opts.instant){ pushDmgPopup(target,'+'+gain,{color:color,dur:dur}); return; }
      var win=opts.winSec!=null?opts.winSec:0.45;
      var nowT=(G.playT!=null?G.playT:(G.t!=null?G.t:0));
      if(target._healPopAt==null) target._healPopAt=-1e9;
      target._healPopAcc=(target._healPopAcc||0)+gain;
      if(nowT-target._healPopAt>=win){
        pushDmgPopup(target,'+'+Math.round(target._healPopAcc),{color:color,dur:dur});
        target._healPopAcc=0;
        target._healPopAt=nowT;
      }
    }
    function flushHealPopup(target){
      if(!G||G.simMode||SIM_RUN||!target)return;
      if(target._healPopAcc>0){ pushDmgPopup(target,'+'+Math.round(target._healPopAcc),{color:SKPal.greenBright,dur:0.78}); }
      target._healPopAcc=0; target._healPopAt=null;
    }
    function markDownedVisual(victim,ang,knockDistOpt,knockDurOpt){
      if(!victim)return;
      const a=Number.isFinite(ang)?ang:0;
      victim._hitFlashT=0.18;
      victim._hpHitT=0.32;
      victim._knockDownT=0.36;
      victim._knockDownDur=0.36;
      victim._fallDir=Math.cos(a)>=0?1:-1;
      victim._landFxDone=false;
      applyKnockback(victim,a,knockDistOpt!=null?knockDistOpt:0.55,knockDurOpt!=null?knockDurOpt:0.22);
    }
    function triggerHitFeedback(victim,ang,opts){
      if(!victim||!G)return;
      opts=opts||{};
      const a=Number.isFinite(ang)?ang:0;
      const audR=(SKSanity&&SKSanity.SOUND&&SKSanity.SOUND.shotR)||18;
      if(opts.shield){
        victim._hitFlashT=Math.max(victim._hitFlashT||0,0.10);
        applyKnockback(victim,a,opts.knockDist!=null?opts.knockDist:0.18,opts.knockDur||0.11);
        pushDmgPopup(victim,opts.text||'护盾抵挡',{shield:true,color:SKPal.sand});
        if(!G.simMode&&!SIM_RUN&&playerAudibleAt(victim.x,victim.y,audR)&&SND.hit){
          SND.hit(SND.volAt(victim.x,victim.y,0.72),true);
        }
        return;
      }
      if(opts.lethal){
        markDownedVisual(victim,a,opts.knockDist,opts.knockDur);
        const popTxt=opts.text||(opts.dmg!=null?('-'+Math.round(opts.dmg)+' 击倒!'):'击倒!');
        pushDmgPopup(victim,popTxt,{crit:true});
        if(!G.simMode&&!SIM_RUN&&playerAudibleAt(victim.x,victim.y,audR)&&SND.knockdown){
          SND.knockdown(SND.volAt(victim.x,victim.y,0.90));
        }
        if(!G.spectMode&&victim===G.me){
          G._hitDirAlert={ang:a+Math.PI,t:0.62,dur:0.62};
          G._shakeDur=Math.max(G._shakeDur||0,0.22);
          G._shakeT=Math.max(G._shakeT||0,0.22);
          G._shakeMag=Math.max(G._shakeMag||0,4.8);
        }
        return;
      }
      victim._hitFlashT=Math.max(victim._hitFlashT||0,0.14);
      victim._hpHitT=Math.max(victim._hpHitT||0,0.28);
      if((opts.knockDist==null||opts.knockDist>0)&&(opts.knockDur==null||opts.knockDur>0)){
        applyKnockback(victim,a,opts.knockDist!=null?opts.knockDist:0.28,opts.knockDur||0.14);
      }
      if(opts.dmg!=null||opts.text!=null){
        pushDmgPopup(victim,opts.text!=null?opts.text:opts.dmg,{crit:!!opts.crit,color:opts.color});
      }
      if(!G.simMode&&!SIM_RUN&&!opts.muteSnd&&playerAudibleAt(victim.x,victim.y,audR)&&SND.hit){
        SND.hit(SND.volAt(victim.x,victim.y,0.75),false);
      }
      if(!G.spectMode&&victim===G.me){
        G._hitDirAlert={ang:a+Math.PI,t:0.55,dur:0.55};
        G._shakeDur=Math.max(G._shakeDur||0,0.14);
        G._shakeT=Math.max(G._shakeT||0,0.14);
        G._shakeMag=Math.max(G._shakeMag||0,3.2);
      }
    }
    /* 竞技对抗模式（热点争夺 / 爆破）队伍规模：玩家可选 5v5 / 6v6 / 7v7，经 opts.teamSize 进入；
       仅当该模式在 MODES_EXT 声明 teamSizeOptions 白名单且取值合法时覆盖默认 teamSize，其余模式忽略。 */
    let _extCfgCache = { id: null, ts: null, base: null, cfg: null };
    function _resolveExtCfg(id){
      const base=(id&&SKSanity.MODES_EXT&&SKSanity.MODES_EXT[id])||{};
      const opts=MODE_OPTS_WANT;
      if(!opts||opts.teamSize==null||!Array.isArray(base.teamSizeOptions)||!base.teamSizeOptions.length)return base;
      const ts=parseInt(opts.teamSize,10);
      if(base.teamSizeOptions.indexOf(ts)<0||ts===base.teamSize)return base;
      if(_extCfgCache.id===id&&_extCfgCache.ts===ts&&_extCfgCache.base===base)return _extCfgCache.cfg;
      const cfg=Object.assign({},base,{teamSize:ts});
      _extCfgCache={id:id,ts:ts,base:base,cfg:cfg};
      return cfg;
    }
    function _extCtx(){
      const id=G&&G.extMode;
      const cfg=_resolveExtCfg(id);
      return {
        G, M, cfg,
        banner, toast, logEvent, addStat, ensureStat, noteDmgDealt, noteDmgAbsorbed,
        setRoomLit(rid, on){ if(G&&G.lit) G.lit[rid]=!!on; },
        roomById(rid){ return M.rooms.find(r=>r.id===rid)||null; },
        roomIdAt, roomNameById, randIn, nearestFree, free, losNow, coverBlocksRay, observerVisionAt, losBulletNow,
        /* 烟雾遮蔽判据（含实心掩体/走廊墙阻挡：烟雾不可隔掩体遮蔽另一侧视线） */
        smokeBlocks(ox,oy,x,y){ return smokeBlocksWithCover(ox,oy,x,y); },
        /* 2026-12-22 热点模式复活安全判定：复用 observerVisionAt 扫 24 个朝向取最坏情况（同源，不另写视野） */
        seenBy(e,x,y){
          if(!e)return false;
          if(Math.abs(x-e.x)>10.6||Math.abs(y-e.y)>6.6)return false;
          const al=(G&&(G.extMode==='control'||G.extMode==='demolition'))?false:!!e.alien;
          for(let k=0;k<24;k++){ if(observerVisionAt(e.x,e.y,al,k*Math.PI/12,x,y))return true; }
          return false;
        },
        findPath:astar, stepMove, moveSpeed, fireShot, fireShotBot, spawnBullet, knife, knifeBot, damageBot, botPos, botDead, endGame, pushCombatFeedback, pushKillFeed, d2seg, SND, recordAssistDmg, grantAssists, scoreDmgFor, scoreKillFor, doorBlockedSegment,
        applyKnockback, pushDmgPopup, pushHealPopup, flushHealPopup, markDownedVisual, triggerHitFeedback, resolveImpactMaterial, pushDecal, emitWallImpact,
        isHostile(a,b){
          if(!a||!b||a===b)return false;
          if(G&&G.ffaMode)return true;
          return a.alien!==b.alien;
        },
        respawnAgent(a, rid){
          if(!a)return;
          const rm=(rid&&M.rooms.find(r=>r.id===rid))||M.rooms[Math.floor(Math.random()*M.rooms.length)];
          const sp=randIn(rm);
          a.x=sp[0];a.y=sp[1];a.alive=true;a.downed=false;a.exiled=false;a.detained=false;
          a.path=null;a.doing=0;a._doing=null;a.stunT=0;a.drag=null;
        }
      };
    }
    function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
    function randIn(r){
      /* 2026-11-19 A12：取点内缩 ≥2.2 米，不再把「贴墙 / 房间四角」当合法目标。
         这是全仓所有空闲取点的公共入口，改这一处即可同时修掉出生点、
         幽灵游荡、避人反打点贴墙的老毛病。 */
      const x0=r.rect[0],y0=r.rect[1],w=r.rect[2],h=r.rect[3];
      const inset=Math.min(2.2,w/4,h/4);
      for(let k=0;k<240;k++){
        const x=x0+inset+Math.random()*Math.max(.2,w-inset*2);
        const y=y0+inset+Math.random()*Math.max(.2,h-inset*2);
        /* 复活/落点必须同时通过 point-free 与连续站立判定（0.32 半径），
           彻底杜绝生成在掩体/墙体碰撞圈内导致无法移动 */
        /* 2026-12-31：除可站立外还必须落在房间主连通域内，拒绝被掩体/墙体围死的边缘口袋 */
        if(free(x,y)&&inPoly(x,y,r.poly)&&_geoCanStand(x,y,MOVE_R+0.02)&&_geoInRoomMain(r,x,y,MOVE_R+0.02))return[x,y];
      }
      /* 兜底：主连通域锚点（确定可站立且四通八达）优先于 nearestFree */
      const _mp=_geoRoomMainPoint(r,MOVE_R+0.02);
      if(_mp)return[_mp[0],_mp[1]];
      return nearestFree(x0+w/2,y0+h/2,MOVE_R+0.02);
    }
    function bridgeSpawnSpots(br,count){
      if(!br||count<=0)return[];
      const [rx,ry,rw,rh]=br.rect;
      const freeClear=(x,y,pad)=>{
        if(!inPoly(x,y,br.poly)||!free(x,y))return false;
        if(!_geoInRoomMain(br,x,y,MOVE_R))return false;
        return !pad||(free(x-pad,y)&&free(x+pad,y)&&free(x,y-pad)&&free(x,y+pad));
      };
      const out=[];
      const addIfOk=(x,y,minD,pad)=>{
        if(out.length>=count||!freeClear(x,y,pad))return false;
        for(const q of out) if(Math.hypot(q[0]-x,q[1]-y)<minD)return false;
        out.push([+x.toFixed(2),+y.toFixed(2)]);
        return true;
      };
      /* 0 号位优先留给玩家：靠近主通道/门口的开阔走道，远离桌椅与结构柱 */
      const playerNorms=[[0.19,0.78],[0.50,0.175],[0.91,0.50],[0.88,0.78]];
      for(const [u,v] of playerNorms){
        if(addIfOk(rx+u*rw,ry+v*rh,0,0.45))break;
      }
      /* 其余席位沿外围走道环线均匀分布（相对 br.rect 缩放，bridge 平移时自动适配） */
      const ringNorms=[
        [0.14,0.20],[0.26,0.20],[0.38,0.20],[0.50,0.185],[0.62,0.20],[0.74,0.20],[0.86,0.20],
        [0.90,0.34],[0.92,0.50],[0.79,0.44],[0.79,0.62],[0.90,0.67],
        [0.86,0.775],[0.72,0.775],[0.58,0.775],[0.44,0.775],[0.31,0.775],
        [0.10,0.67],[0.23,0.62],[0.09,0.50],[0.23,0.42],[0.10,0.34]
      ];
      const baseDist=Math.min(3.0,Math.min(rw,rh)*0.22);
      for(const [minD,pad] of [[baseDist,0.45],[baseDist*0.6,0.25],[baseDist*0.35,0]]){
        if(out.length>=count)break;
        for(const [u,v] of ringNorms) addIfOk(rx+u*rw,ry+v*rh,minD,pad);
      }
      while(out.length<count) out.push(randIn(br));
      return out;
    }
    function placeInBridge(br,list,meAgent){
      if(!br||!list||!list.length)return;
      const spots=bridgeSpawnSpots(br,list.length);
      const hasMe=!!(meAgent&&list.includes(meAgent));
      const rest=shuffle(hasMe?spots.slice(1):spots.slice());
      let k=0;
      for(const a of list){
        const p=(hasMe&&a===meAgent&&spots.length)?spots[0]:(rest[k++]||randIn(br));
        a.x=p[0]; a.y=p[1];
      }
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
       有活人进入 3 米内自动滑开；关门后同时阻挡移动与视线。 */
    /* 方案 A 第一批：空间与资源域常量已外提到 js/t2/space.js（数值一个未改），
       此处保留同名局部别名，下游代码无需改动。 */
    /* 自动门与供电/电闸/暂停（已拆至 js/engine/ship-sys.js#SKShipSys） */
    const DOOR_OPEN_R=SKT2Space.DOOR_OPEN_R, DOOR_CLOSE_R=SKT2Space.DOOR_CLOSE_R,
          DOOR_SPEED=SKT2Space.DOOR_SPEED, DOOR_W=SKT2Space.DOOR_W, DOOR_PASS=SKT2Space.DOOR_PASS,
          DOOR_SCAN_TIME=SKShipSys.DOOR_SCAN_TIME;
    let _ship = null;
    function _ensureShip(){
      if(_ship)return _ship;
      _ship=SKShipSys.create({
        getG:()=>G,getSND:()=>SND,M,segX,los,
        losSight:SKGeo.losSight,losBullet:SKGeo.losBullet,
        DOOR_OPEN_R,DOOR_CLOSE_R,DOOR_SPEED,DOOR_W,DOOR_PASS,
        roomIdAt,hear,aiHear,envNotice,credBroadcast,noticeAction,
        logEvent,pulseHud,toast,newGame,stop
      });
      return _ship;
    }
    function buildDoors(){ return _ensureShip().buildDoors(); }
    function doorScanRule(d){ return _ensureShip().doorScanRule(d); }
    function doorTick(dt){ return _ensureShip().doorTick(dt); }
    function doorAutoSound(d){ return _ensureShip().doorAutoSound(d); }
    function doorBlockedSegment(x1,y1,x2,y2){ return _ensureShip().doorBlockedSegment(x1,y1,x2,y2); }
    function losNow(x1,y1,x2,y2){ return _ensureShip().losNow(x1,y1,x2,y2); }
    function losBulletNow(x1,y1,x2,y2){ return _ensureShip().losBulletNow(x1,y1,x2,y2); }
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
        /* 2026-11-06：阈值从「>0」改为「≥0.55」。0.55 米以下在网格里根本站不下人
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
        if(!Array.isArray(w)||w.length<2||!Array.isArray(w[0])||!Array.isArray(w[1]))continue;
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
        const role=a.alien?(G.bioMode?'僵尸':'内鬼'):'人类';
        if(r.sp.textContent!==role)r.sp.textContent=role;
        if(r.line!==line){r.line=line;r.i.textContent=line;}
        if(r.res!==res){r.res=res;r.u.textContent=res;}
        if(r.cls!==cls){r.cls=cls;r.root.className=cls;}
      }
    }
    function syncDevUi(){
      if(SIM_RUN)return;
      const on=!!(G&&(G.dev||(G.spectMode&&G.spectDev!==false)));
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
        if(hud)hud.style.top=on?Math.max(96,off+14)+'px':'';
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
          end.style.paddingTop='';
          end.style.alignItems='';
        }
        const endCard=document.querySelector('#end .card');
        if(endCard)endCard.style.maxHeight='';
      };
      place();
      if(on&&typeof requestAnimationFrame==='function')requestAnimationFrame(place);
      if(on)setTimeout(place,80);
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
    function refreshLight(){ return _ensureShip().refreshLight(); }
    function applyRoomOut(){ return _ensureShip().applyRoomOut(); }
    function outBlocksDoing(a){ return _ensureShip().outBlocksDoing(a); }
    function roomOutTick(dt){ return _ensureShip().roomOutTick(dt); }
    function breakerOnTime(){ return _ensureShip().breakerOnTime(); }
    function breakerOffTime(){ return _ensureShip().breakerOffTime(); }
    function breakerPullTime(){ return _ensureShip().breakerPullTime(); }
    function breakerPuller(){ return _ensureShip().breakerPuller(); }
    function pullBreaker(actor){ return _ensureShip().pullBreaker(actor); }
    function togglePause(){ return _ensureShip().togglePause(); }
    function restartGame(){ return _ensureShip().restartGame(); }
    function exitToMenu(){ return _ensureShip().exitToMenu(); }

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
    /* 拖拽统一降速到 2.5 米/秒；AI 与玩家共用同一入口，避免出现"AI 拖着尸体跑得比人快" */
    const DRAG_SPEED=SKT2Space.DRAG_SPEED;
    function moveSpeed(a){
      if(a&&a.drag!=null)return DRAG_SPEED;
      let sp=MOVE_SPEED;
      const escortNoBoost=!!(G&&G.extMode==='escort'&&a&&a.alien);
      if(!escortNoBoost&&a&&a.rushT>0){
        const R=SKSanity.RUSH;
        const frac=R.decay?Math.max(0,Math.min(1,a.rushT/Math.max(0.01,R.dur||1))):1;
        const p=R.decayPow||1;
        const curve=R.decay?(1-Math.pow(1-frac,p)):1;
        sp*=(1+(R.mul-1)*curve);
      }
      if(!escortNoBoost&&a&&a.pipeRushT>0)sp*=(SKSanity.PIPE.burstMul||1.4);
      if(G&&G.extMode==='escort'&&a){
        const _ecfg=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort)||{};
        if(a._isVip){
          /* V4.3.3（仅 Map 2 护送）：博士分阶段血量移速统一在此结算
             基础 = MOVE_SPEED × vipSpeedMul（2.5 米/秒）；二档（HP<=2000）再 +vipTier2SpeedAdd（+0.5 米/秒）；
             随后乘减速系数：受击叠层减速与手雷减速合成后，三档（HP<=1000）按韧性把减速幅度减半。
             注意：escort.js 直接使用 moveSpeed(vip)，不再二次乘 vipSpeedMul */
          const _tier=a._vipTier|0||1;
          let _slowFactor=1;
          if((a._escNadeSlowT||0)>0)_slowFactor*=(_ecfg.nadeSlowMul!=null?_ecfg.nadeSlowMul:0.5);
          if((a._vipSlowT||0)>0&&(a._vipSlowStacks|0)>0){
            const _slStep=_ecfg.vipHitSlowPerStack!=null?_ecfg.vipHitSlowPerStack:0.10;
            const _slMax=_ecfg.vipHitSlowMaxStacks!=null?_ecfg.vipHitSlowMaxStacks:3;
            _slowFactor*=Math.max(0.7,1-_slStep*Math.min(_slMax,a._vipSlowStacks|0));
          }
          const _ten=(_tier>=3)?Math.max(0,Math.min(1,_ecfg.vipTier3Tenacity!=null?_ecfg.vipTier3Tenacity:0.5)):0;
          if(_ten>0&&_slowFactor<1)_slowFactor=1-(1-_slowFactor)*(1-_ten);
          const _vipMul=_ecfg.vipSpeedMul!=null?_ecfg.vipSpeedMul:0.625;
          const _vipAdd=(_tier>=2)?(_ecfg.vipTier2SpeedAdd!=null?_ecfg.vipTier2SpeedAdd:0.5):0;
          sp=(MOVE_SPEED*_vipMul+_vipAdd)*_slowFactor;
        }else{
          if(!a.alien&&a._inVipAura)sp*=1.1;
          /* V4.3.1（仅 Map 2 护送）：手雷命中附加 50% 减速（配置真源 nadeSlowMul） */
          if((a._escNadeSlowT||0)>0)sp*=(_ecfg.nadeSlowMul!=null?_ecfg.nadeSlowMul:0.5);
        }
      }
      if(G&&G.terminator&&a&&a.alien)sp*=1.4;
      if(G&&G.brawlMode&&a){
        if((a._brawlBoostT||0)>0)sp*=((SKSanity.BRAWL&&SKSanity.BRAWL.supplyBoostMul)||1.4);
        if(!a.alien){
          const lost=G.brawlLostHumans|0;
          if(G.bioMode){
            /* 生化人类成长改由积分商店三项升级提供（+10% 移速/次，上限 2 次）；旧进化移速加成已移除；英雄不继承人类升级 */
            if(!a._brawlUlt&&a._bioUpg&&(a._bioUpg.spd|0)>0)sp*=(1+0.10*Math.min(2,a._bioUpg.spd|0));
            if(a._brawlUlt)sp*=((SKSanity.BIO&&SKSanity.BIO.ultSpeedMul)||1.2);
            if(a._brawlBurst&&a._brawlBurst.left>0)sp*=((SKSanity.BIO&&SKSanity.BIO.ultBurstSlow)||0.8);
          }else{
            /* 2027-01-02 用户裁定：人类守卫核心人类基础移速 +30%（SKSanity.BRAWL.humanSpeedMul；
               独存加成与开镜/开火减速仍各自独立叠加；僵尸不享受） */
            sp*=(SKSanity.BRAWL&&SKSanity.BRAWL.humanSpeedMul)||1.3;
            if(lost>=2)sp*=1.4;
            else if(lost===1)sp*=1.2;
          }
        }else{
          if(G.bioMode){
            if((a._brawlEvo|0)>=((SKSanity.BIO&&SKSanity.BIO.zombieEvoNeed1)||2))sp*=((SKSanity.BIO&&SKSanity.BIO.zombieEvo3SpeedMul)||1.1);
          }
          if(G.brawlFrenzy)sp*=1.2;
        }
        const noSlow=G.bioMode?((a._brawlEvo|0)>=((SKSanity.BIO&&SKSanity.BIO.zombieEvoNeed2)||5)):_brawlAlienEvolved(a);
        if(a.alien&&a._knifeCharge&&!a._knifeCharge.fired&&a._knifeCharge.charging!==false&&!noSlow){
          sp*=((SKSanity.BRAWL&&SKSanity.BRAWL.knifeThrowSlow)||0.8);
        }
        if(a.alien&&(a._brawlDashT||0)>0){
          sp*=((SKSanity.BRAWL&&SKSanity.BRAWL.alienDashSpeedMul)||1.4);
        }
      }
      /* V4.4+ 多主武器：开镜 / 开火减速 / 持枪移速增减 / 移速地板 35% 统一在 SKWeaponEcon.applyMoveModifiers 结算（R20） */
      if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode&&SKWeaponEcon.isRifleMode(G)&&!(a&&a._isVip)){
        if(SKWeaponEcon.applyMoveModifiers)sp=SKWeaponEcon.applyMoveModifiers(G,a,sp);
        else if(a&&a._ads)sp*=0.78;
      }else if(a&&a._ads)sp*=((a._aiAds&&SKSanity.AI_ADS&&SKSanity.AI_ADS.moveMul!=null)?SKSanity.AI_ADS.moveMul:0.78);
      if(a&&(a._gadgetSlowT||0)>0&&global.SKGadgets&&SKGadgets.getSlowFactor)sp*=SKGadgets.getSlowFactor(a);
      return sp;
    }
    /* 击杀加速的唯一授予入口：只由"把人放倒"的结算调用（knife / fireShot）。
       绑放倒而不绑致死 —— 这游戏里刀枪都只把人打成濒死，真死常在天亮失血/驱逐，
       绑致死等于没有这个机制。绝不从 redT 推导：红身是目击证据与表现，
       rushT 是体力状态，两者时长相等只是巧合。 */
    function killRushStart(a){
      const R=SKSanity.RUSH;
      if(!a||!a.alive)return;
      /* 2026-12-22 热点争夺（control）/ 爆破模式（demolition）：纯枪战绝对对称，双方都不吃击杀加速 */
      if(G&&(G.extMode==='control'||G.extMode==='demolition'))return;
      if(G&&G.extMode==='escort'&&a.alien)return;
      if(R.alienOnly&&!a.alien)return;
      a.rushT=R.dur;
      if(G.simMode&&G.simStats)G.simStats.rushKills=(G.simStats.rushKills||0)+1;
    }
    function walkTo(a,x,y){
      /* 2027-01-01：不再在入口清零 _stuckT（原先 AI 每帧调用 walkTo 会把 stepMove 的卡死计时
         永远压在 0，拐角兜底形同虚设）。_stuckT 只由 stepMove 按“是否真的产生位移”维护：
         只要还在走就自动归零；连续 0.7 秒推不动就脱困重寻路，与重寻路频率无关。 */
      if(G&&G.terminator&&!freeFly(a)){
        const tr=roomAt(x,y), cr=roomAt(a.x,a.y);
        if(cr!==tr){
          const fb=cr||roomByTag('bridge')||M.rooms[0];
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
      /* 寻路目标滞后合并（业界 goal hysteresis + repath interval）：AI 目标微调 <0.6 米且已有路径时沿原路走；
         且非跳变移动（<1.25 米）在 0.35s 重寻路冷却期内复用现有路径（移动步进仍每 1/60s 执行，动作不卡顿）。 */
      if((a!==G.me||G.spectMode)&&a.path&&a.path.length&&a._lastGx!=null){
        const gDx=x-a._lastGx, gDy=y-a._lastGy, gD2=gDx*gDx+gDy*gDy;
        if(gD2<0.36)return;
        const nowPT=(G.playT||0);
        if(gD2<1.5625&&(nowPT-(a._lastPathAt||-99))<0.35)return;
      }
      a._lastGx=x;a._lastGy=y;a._lastPathAt=(G.playT||0);
      const p=astar(a.x,a.y,x,y);
      if(!p&&(a!==G.me||G.spectMode)){a._pathCD=1.2;a._failX=x;a._failY=y;}
      if(p){
        a._failX=null;a._failY=null;
        if(a.moving&&p.length>1&&pathClear(a.x,a.y,p[1][0],p[1][1]))p.shift();
        a.path=p;
      }
    }
    /* 旁观者相机：不在对局里，直线穿墙、9 米/秒，不参与任何碰撞与判定 */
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
    function setCollisionDebug(on){
      COLLISION_DEBUG=!!on;
      if(G)G.collisionDebug=COLLISION_DEBUG;
      if(typeof toast==='function')toast(COLLISION_DEBUG?'碰撞线框审查：开（Alt+C 关闭）':'碰撞线框审查：关');
      return COLLISION_DEBUG;
    }
    /* 按移动半径验证两点间直线全程可站（每 0.06m 采样）且不跨门 */
    function _walkLineOk(x0,y0,x1,y1){
      const d=Math.hypot(x1-x0,y1-y0);
      if(d<1e-4)return true;
      if(doorBlockedSegment(x0,y0,x1,y1))return false;
      const n=Math.max(2,Math.ceil(d/0.06));
      for(let i=1;i<n;i++){
        const t=i/n;
        if(!moveOk(x0+(x1-x0)*t,y0+(y1-y0)*t))return false;
      }
      return true;
    }
    /* 贴墙夹缝脱困（2027-01-01）：角色可站（半径 0.30）但不足寻路净空（CORR_NAV_PAD 0.34）时，
       A* 的 nearestFree 会把起点吸附到 0.4m 格心 —— 可能落在薄掩体另一侧，
       返回一条永远走不到的首航点（stepMove 每帧朝它推进 0 位移，重寻路仍得同一条）。
       这里从当前位置做 12 向 × 4 半径的可达采样：候选点必须与起点按移动半径直线连通且满足寻路净空，
       优先离目标更近者。返回 [x,y] 或 null。 */
    function _unstickEscape(a,dest){
      const NAV=(global.SKGeo&&global.SKGeo.CORR_NAV_PAD)||0.34;
      const bx=a.x,by=a.y;
      const dgx=dest?dest[0]:bx,dgy=dest?dest[1]:by;
      const curD=Math.hypot(dgx-bx,dgy-by);
      const radii=[0.16,0.28,0.42,0.58];
      let best=null,bestScore=1e9;
      for(let di=0;di<12;di++){
        const th=di*Math.PI/6,ux=Math.cos(th),uy=Math.sin(th);
        for(let ri=0;ri<radii.length;ri++){
          const r=radii[ri];
          const qx=bx+ux*r,qy=by+uy*r;
          if(!moveOk(qx,qy))continue;
          if(!_geoCanStand(qx,qy,NAV))continue;
          if(!_walkLineOk(bx,by,qx,qy))continue;
          const nd=Math.hypot(dgx-qx,dgy-qy);
          const score=nd+r*0.4-(nd<curD-0.08?0.5:0);
          if(score<bestScore){bestScore=score;best=[qx,qy];}
          break;
        }
      }
      return best;
    }
    function stepMove(a,dt,sp){
      /* stunT：僵直计时，与保安拘留同样只挡移动（医疗包施救/自救/医疗无人机救起均为 6 秒） */
      if(a.detained||(a.stunT||0)>0){a.moving=false;return true;}
      if(!a.path||!a.path.length){a.moving=false;a._vx=0;a._vy=0;return true;}
      a.moving=true;
      const ox=a.x, oy=a.y;
      const fly=freeFly(a);
      a._vx=0; a._vy=0;
      let left=sp*dt;
      const MAX_SUB=0.14;
      let blockedWall=false;
      while(left>0&&a.path.length){
        const p=a.path[0],dx=p[0]-a.x,dy=p[1]-a.y,d=Math.hypot(dx,dy);
        if(d<0.02){a.path.shift();continue;}
        if(Math.abs(dx)>Math.abs(dy)) a.dir=dx>0?'right':'left'; else a.dir=dy>0?'down':'up';
        const step=Math.min(left,d,MAX_SUB);
        const reach=(step>=d-1e-6);
        const nx=reach?p[0]:(a.x+dx/d*step);
        const ny=reach?p[1]:(a.y+dy/d*step);
        if(!fly&&doorBlockedSegment(a.x,a.y,nx,ny)){
          a.moving=false;a._doorWaitT=(a._doorWaitT||0)+dt;
          if(a._doorWaitT>DOOR_SCAN_TIME+0.8){a._doorWaitT=0;a.path=null;a._pathCD=0.5;}
          return false;
        }
        a._doorWaitT=0;
        if(fly||(moveOk(nx,ny)&&moveOk((a.x+nx)/2,(a.y+ny)/2))){
          a.x=nx;a.y=ny;left-=step;
          if(reach)a.path.shift();
        }else{
          /* V4.2 连续几何滑墙：resolveMove 内部先推离静态墙/斜墙/掩体，再串联走廊 OBB 推离，
             最后做连续轴向贴墙滑行；门禁仍由 doorBlockedSegment 兜底。 */
          let slid=false;
          if(typeof _geoResolveMove==='function'){
            const rm=_geoResolveMove(a.x,a.y,nx,ny,MOVE_R);
            if(rm&&Math.hypot(rm.x-a.x,rm.y-a.y)>1e-5&&moveOk(rm.x,rm.y)&&!doorBlockedSegment(a.x,a.y,rm.x,rm.y)){
              a.x=rm.x; a.y=rm.y; slid=true;
            }
          }
          if(slid){
            left-=step;
          }else{
            blockedWall=true;
            left=0;
            /* 2027-01-01：贴脸航点（d<0.12）被挡时立刻丢弃该死点、下一帧接后续航点，
               避免 d 卡在 [0.02,0.12) 既不命中 d<0.02 的自动 shift、又被 moveOk 拒绝导致永久站桩 */
            if(d<0.12&&a.path.length>1){ a.path.shift(); a._stuckT=0; }
          }
        }
      }
      /* 第二层安全兜底（绝不穿模）：若意外落在非法位置，优先退回移动前合法起点，其次才 nearestFree */
      if(!fly&&!moveOk(a.x,a.y)){
        if(moveOk(ox,oy)){ a.x=ox; a.y=oy; }
        else { const f=nearestFree(a.x,a.y); a.x=f[0]; a.y=f[1]; }
      }
      if(blockedWall&&a===G.me&&a.path&&a.path.length===1)a.path=null;
      /* 拐角卡死兜底（2027-01-01 重做）：路径还在但连续 0.7 秒没有位移 ⇒ AI 先沿可达方向脱困一小步，
         再从满足寻路净空的落点续接 A*；仅在仍无解时退回旧的 nearestFree / 直接重寻路。 */
      if(!freeFly(a)&&a.path&&a.path.length){
        if(Math.hypot(a.x-ox,a.y-oy)<0.004)a._stuckT=(a._stuckT||0)+dt;
        else{a._stuckT=0;a._unstickN=0;}
        if(a._stuckT>0.7){
          a._stuckT=0;
          const dest=a.path[a.path.length-1];
          let escaped=false;
          if(a!==G.me){
            const esc=_unstickEscape(a,dest);
            if(esc){
              a._unstickN=(a._unstickN||0)+1;
              const p2=astar(esc[0],esc[1],dest[0],dest[1]);
              if(p2&&p2.length&&_walkLineOk(esc[0],esc[1],p2[0][0],p2[0][1])){
                a.path=[[esc[0],esc[1]]].concat(p2);
              }else{
                a.path=[[esc[0],esc[1]]];   /* 先走到净空点，由 AI 下一拍重算整条路径 */
              }
              a._failX=null;a._failY=null;a._pathCD=0.35;
              escaped=true;
            }
          }
          if(!escaped){
            /* 仅在确实处于非法位置时才脱困拉回，且禁止跨门/穿墙传送 */
            if(!moveOk(a.x,a.y)){
              const f=nearestFree(a.x,a.y);
              if(!doorBlockedSegment(a.x,a.y,f[0],f[1])&&losWalls(a.x,a.y,f[0],f[1])){
                a.x=f[0];a.y=f[1];
              }else if(moveOk(ox,oy)){
                a.x=ox;a.y=oy;
              }
            }
            if((a._pathCD||0)<=0){
              const np=astar(a.x,a.y,dest[0],dest[1]);
              a.path=np;
              if(!np&&a!==G.me){a._pathCD=0.8;a._failX=dest[0];a._failY=dest[1];}
              else a._pathCD=0.35;
            }else{
              a.path=null;
            }
          }
        }
      }else{a._stuckT=0;a._unstickN=0;}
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
          /* 声纹：自己与别人的脚步均标出声纹环，自己的用专属金色虚线环区分 */
          if(dme<14) hear(a.x,a.y,'step',a===G.me?0.56:Math.max(0.22,0.76*(1-dme/14)),a===G.me);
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
    function pipeOpts(from){ return M.pipes.map((q,i)=>({q,i})).filter(o=>o.q!==from&&(!G||!G.tutorialMode||!G.tutPipeRooms||G.tutPipeRooms[o.q.room])); }
    function openPipePick(from){
      if(!G||G.meet||G.over||G.inspect||G.camView||G.sabPick)return false;
      const me=G.me;
      if(!me.alive||me.downed||me.detained||(me.stunT||0)>0)return false;
      if(G.extMode==='demolition'){
        toast('爆破模式禁用管道，请沿战术通道推进');
        return false;
      }
      if(!me.alien&&!G.designMode&&G.extMode!=='control'){
        toast(G.bioMode ? '只有僵尸能使用管道' : (G.extMode==='escort' ? '只有伏击手能使用管道' : (G.extMode ? '该模式不能使用管道' : '只有内鬼能使用管道')));
        return false;
      }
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
          +'<span class="pr">'+nm+'</span><span class="pd">'+d.toFixed(0)+' 米</span></button>';
      }).join('');
      [...box.children].forEach(btn=>{btn.onclick=()=>pickPipe(+btn.dataset.pipe);});
      const mob=global.SKTouch&&SKTouch.isTouchMode();
      document.getElementById('pipe-sub').textContent=
        '当前：'+roomNameById(from.room)+' 管道口'+(mob?' · 点击选择出口':(' · 数字键 1–'+opts.length+' 直接选择'));
      document.getElementById('pipe').classList.remove('hide');
      SND.interact(); hear(from.x,from.y,'pipe',0.8,true);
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
      if(G.extMode==='demolition')return false;
      if(!me.alien&&!G.designMode&&G.extMode!=='control')return false;
      if(me.drag!=null)releaseDragBy(me,true);
      me.x=to.x;me.y=to.y;me.path=null;me.moving=false;me._stepAcc=0;
      /* 冷却在**真的钻过去之后**才计（打开选择框又取消不该罚）；与 AI 同一个冷却。
         2026-12-22 热点模式（control）：双方开放管道，每人独立 20s 冷却，不随复活重置。 */
      const _hcP=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT.control)||{};
      me._pipeCD=(G.brawlMode&&G.brawlFrenzy)?0:(G.extMode==='control'?(_hcP.pipeCooldownSec!=null?_hcP.pipeCooldownSec:20):(G.extMode==='escort'&&SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort&&SKSanity.MODES_EXT.escort.ambushPipeCD!=null?SKSanity.MODES_EXT.escort.ambushPipeCD:SKSanity.PIPE.cooldown));
      if(me.alien&&G.extMode!=='escort'&&G.extMode!=='control')me.pipeRushT=SKSanity.PIPE.burstDur||0.5;
      G.pipePick=null;
      document.getElementById('pipe').classList.add('hide');
      G.fx.push({type:'pipefx',x:to.x,y:to.y,t:0.8,dur:0.8});
      SND.pipe(); hear(to.x,to.y,'pipe',1.1,true);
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
      return M.cover.find(c=>isRoomTag(c.room,'bridge')&&c.label==='圆桌')||null;
    }
    function roundTableClaimSpot(){
      const t=roundTableCover(); if(!t)return null;
      const cx=t.x+t.w/2, cy=t.y+t.h+1.2;
      /* 2026-11-06 掩体重构：圆桌下方 1.2 米现在被一圈议席占住，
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
      /* 2026-12-14：按 SKSanity.SUPPLY 效用权重选择补给目标（提高人类 AI 医疗包权重，兼顾自救与救人）。 */
      const SP=SKSanity.SUPPLY;
      const pts=supplyPoints();
      let best=null, bestScore=-1e9;
      if(a.medkit<1&&supplyCoolLeft('med')<=0){
        const mp=pts.find(q=>q.item==='med');
        const dist=mp?Math.hypot(mp.x-a.x,mp.y-a.y):0;
        let sc=a.alien?SP.medWeightAlien:SP.medWeightHuman;
        if(!a.alien&&G.agents.some(v=>v!==a&&v.alive&&v.downed))sc*=SP.medDownedMul;
        sc-=dist*(SP.medDistBias||0);
        if(sc>bestScore){bestScore=sc;best='med';}
      }
      if(a.bullet<1&&supplyCoolLeft('ammo')<=0){
        const ap=pts.find(q=>q.item==='ammo');
        const dist=ap?Math.hypot(ap.x-a.x,ap.y-a.y):0;
        let sc=SP.ammoWeight;
        if(!a.alien&&bestKnownTarget(a))sc+=(SP.ammoKnownBonus||0);
        sc-=dist*(SP.medDistBias||0);
        if(sc>bestScore){bestScore=sc;best='ammo';}
      }
      return best;
    }
    function qualDesk(){ return roundTableClaimSpot(); }
    function nearMonitor(a){
      const m=camMonitor();
      return (m&&Math.hypot(m.x-a.x,m.y-a.y)<1.8)?m:null;
    }
    function inCamRoom(a){const r=roomAt(a.x,a.y);return !!(r&&isRoomTag(r,'cam'));}
    function openCams(){
      if(!G||G.over||G.meet||G.inspect||G.pipePick||G.sabPick)return false;
      const me=G.me;
      if(!me.alive||me.downed||me.detained||(me.stunT||0)>0)return false;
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
    function hear(x,y,kind,str,isMe,rad){
      /* A 批（2026-11-05）：**听觉不受 UI 遮罩影响** —— 只有 suspend 才断。
         以前这里写死 `G.camView` 直接 return，等于"看监控就聋了"，与三态口径冲突。 */
      if(!G||attention(G.me)==='suspend')return;
      if(!G.me||!G.me.alive)return;
      const alienOnly=(kind==='knife'||kind==='pipe'||kind==='sabotage'||kind==='bot');
      const mul=(alienOnly&&SKSanity.SOUND&&SKSanity.SOUND.alienActMul)?SKSanity.SOUND.alienActMul:1;
      const baseR=(rad!=null&&rad>0)?rad:(
        kind==='knife'?(SKSanity.SOUND&&SKSanity.SOUND.knifeR||14):
        kind==='shot'?(SKSanity.SOUND&&SKSanity.SOUND.shotR||20):
        kind==='scream'?(SKSanity.SOUND&&SKSanity.SOUND.screamR||15):
        kind==='medbot'?(SKSanity.SOUND&&SKSanity.SOUND.medbotR||12):
        kind==='pipe'?12:
        kind==='drag'?8:
        kind==='step'?14:18
      );
      const maxR=baseR*mul;
      const d=Math.hypot(x-G.me.x,y-G.me.y);
      if(d>maxR)return;
      if(G.waves.length>52)G.waves.shift();
      G.waves.push({x,y,kind:kind||'step',t:0,dur:0.9+Math.min(0.5,d*0.02),
        str:Math.max(0.22,1-d/maxR)*(str==null?1:str),self:!!isMe});
      /* N5（2026-11-05）：声纹环第一次出现时教一次，之后不再打扰。 */
      if(!G.waveHint&&!isMe){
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
       故障 40 秒内没人连续修满 10 秒就扣 3 点维修进度；天亮前没修完不追罚。
       幽灵不参与故障维修；破坏必须在活着的异形手里（内鬼幽灵另有全局一次「幽灵破坏」）。 */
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
    /* 电闸交互半径（2026-10-31）：锚点对齐到柜体中心后，柜体是 1.6×2.2 米的大件，
       1.6 米时代玩家贴着正面都按不到。三处判定（玩家轮盘 / AI 合闸 / AI 拉闸）共用。 */
    const BREAKER_USE_R=2.0;
    /* ---------------- 异形破坏 / 故障维修（已拆至 js/engine/sabotage.js#SKSabotage） ---------------- */
    const { STAND_ACT, NO_MG_ACT } = global.SKSabotage;
    let _sab = null;
    function _ensureSab(){
      if(_sab)return _sab;
      _sab=SKSabotage.create({
        getG:()=>G,getSimRun:()=>SIM_RUN,getTestRun:()=>TEST_RUN,getSND:()=>SND,
        M,SKSanity,SKMiniGameGetter:()=>global.SKMiniGame,
        SAB_TIME,FIX_TIME,SAB_RANGE,FIX_RANGE,
        nearestFree,roomIdAt,roomNameById,evNow,
        applyRoomOut,refreshLight,hear,aiHear,envNotice,
        witnessAlienAction,ambushSpotFor,credBroadcast,
        noticeTaskAbandon,outBlocksDoing,finishDoing,logEvent,toast,bodyPos
      });
      return _sab;
    }
    function clearSabSpots(){ return _ensureSab().clearSabSpots(); }
    function dmgOfRoom(rid){ return _ensureSab().dmgOfRoom(rid); }
    function sabRoomOk(rid){ return _ensureSab().sabRoomOk(rid); }
    function sabSpot(rid){ return _ensureSab().sabSpot(rid); }
    function nearDmg(a,maxD){ return _ensureSab().nearDmg(a,maxD); }
    function openSabPick(){ return _ensureSab().openSabPick(); }
    function closeSabPick(silent){ return _ensureSab().closeSabPick(silent); }
    function pickSabRoom(rid){ return _ensureSab().pickSabRoom(rid); }
    function damageRoom(a,rid,spot,ghost){ return _ensureSab().damageRoom(a,rid,spot,ghost); }
    function startFix(a,d){ return _ensureSab().startFix(a,d); }
    function finishFix(a){ return _ensureSab().finishFix(a); }
    function tickDoing(a,dt){ return _ensureSab().tickDoing(a,dt); }
    function miniGameOn(){ return _ensureSab().miniGameOn(); }
    function playerMiniGame(a){ return _ensureSab().playerMiniGame(a); }
    function dmgTick(dt){ return _ensureSab().dmgTick(dt); }
    function sabTick(){ return _ensureSab().sabTick(); }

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
      /* 记忆范围也走实际视野：同亮舱整间 / 亮走廊整条 / 7 米手电锥 / 近身圆。
         旧的 a.alien?8:5.5 是 AI 专属扫描半径，玩家能看见的人它却记不住，
         又是一处"AI 和玩家玩的不是同一个游戏"。 */
      const scanR=Math.max(HUMAN_LIGHT_R,sightRangeAt(a.x,a.y));
      /* 濒死致盲（2026-12-15）：被击倒期间保留所在舱室/状况感知，但无法分辨他人身份 */
      if(!a.downed)for(const w of G.agents){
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
              /* 2026-11-21 用户裁定「视野+屏幕内即确证」：红光不再按 4.5 米分级；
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

    /* ---------------- AI 认知层（已拆至 js/ai/cognition.js#SKCognition） ---------------- */
    const FRAME_DT = SKCognition.FRAME_DT, EV_W = SKCognition.EV_W;
    const SGT = SKSanity.SIGHT, HUMAN_LIGHT_R = SGT.humanLightR, HUMAN_DARK_R = SGT.humanDarkR, ALIEN_DARK_R = SGT.alienDarkR;
    let _cog = null;
    function _ensureCog(){
      if(_cog)return _cog;
      _cog=SKCognition.create({
        getG:()=>G,
        M, SKT2AI, SKSanity, SKTrait, SKLines, WIN_PTS, trustMirror, roomIdAt, causeName, losNow, sightRangeAt, openBodyCard, toast, litZoneAt, corrJoinsRoom, evNow, credOf, mindReset, evPush, axisAddT, trustCert, evalAlmost, knownOverride, susAdd, bodyPos, bodyHasLoot, lootBody, lootText, roomAt, los
      });
      return _cog;
    }
    function logEvent(kind,data){ return _ensureCog().logEvent(kind,data); }
    function recordFrame(){ return _ensureCog().recordFrame(); }
    function replayData(){ return _ensureCog().replayData(); }
    function reliaOf(a,i){ return _ensureCog().reliaOf(a,i); }
    function reliaAdd(a,i,w,reason){ return _ensureCog().reliaAdd(a,i,w,reason); }
    function emoAdd(a,i,w,reason){ return _ensureCog().emoAdd(a,i,w,reason); }
    function grudgeAdd(a,i,w){ return _ensureCog().grudgeAdd(a,i,w); }
    function trustAdd(a,i,w){ return _ensureCog().trustAdd(a,i,w); }
    function emotionOf(a,i){ return _ensureCog().emotionOf(a,i); }
    function isPatron(a,i){ return _ensureCog().isPatron(a,i); }
    function credAdd(a,i,w,reason){ return _ensureCog().credAdd(a,i,w,reason); }
    function topCred(a,min){ return _ensureCog().topCred(a,min); }
    function obeyTrustMul(a,leaderSeat){ return _ensureCog().obeyTrustMul(a,leaderSeat); }
    function warmAdd(a,i,w){ return _ensureCog().warmAdd(a,i,w); }
    function warmMate(a){ return _ensureCog().warmMate(a); }
    function settleAccountability(cand){ return _ensureCog().settleAccountability(cand); }
    function recordClaim(a,al){ return _ensureCog().recordClaim(a,al); }
    function defenseNote(def,tgt){ return _ensureCog().defenseNote(def,tgt); }
    function witnessCtxMul(x,y,nSeen){ return _ensureCog().witnessCtxMul(x,y,nSeen); }
    function credBroadcast(actor,kind,x,y){ return _ensureCog().credBroadcast(actor,kind,x,y); }
    function attention(a){ return _ensureCog().attention(a); }
    function canObserve(a){ return _ensureCog().canObserve(a); }
    function observerVisionAt(ox,oy,alien,aimAng,x,y){ return _ensureCog().observerVisionAt(ox,oy,alien,aimAng,x,y); }
    function redSpotVisible(w,x,y){ return _ensureCog().redSpotVisible(w,x,y); }
    function agentAimAng(a){ return _ensureCog().agentAimAng(a); }
    function aiCanSee(a,x,y,_maxD){ return _ensureCog().aiCanSee(a,x,y,_maxD); }
    function aiHear(kind,x,y,rad,extra){ return _ensureCog().aiHear(kind,x,y,rad,extra); }
    function envNotice(kind,x,y,conf){ return _ensureCog().envNotice(kind,x,y,conf); }
    function noticeTaskAbandon(actor,kind){ return _ensureCog().noticeTaskAbandon(actor,kind); }
    function noticeAction(actor,x,y,rad,kind,victim){ return _ensureCog().noticeAction(actor,x,y,rad,kind,victim); }
    function witnessAlienAction(actor,x,y,rad,kind,victim){ return _ensureCog().witnessAlienAction(actor,x,y,rad,kind,victim); }
    function witnessDetain(actor,x,y,rad){ return _ensureCog().witnessDetain(actor,x,y,rad); }
    function isMate(a,i){ return _ensureCog().isMate(a,i); }
    function isMyMate(a){ return _ensureCog().isMyMate(a); }
    function humanishOf(a,i){ return _ensureCog().humanishOf(a,i); }
    function misIdPick(w,realIdx,ex,ey,sceneR){ return _ensureCog().misIdPick(w,realIdx,ex,ey,sceneR); }
    function actionMisIdPick(w,realIdx,ex,ey){ return _ensureCog().actionMisIdPick(w,realIdx,ex,ey); }
    function misIdBump(wrong,real){ return _ensureCog().misIdBump(wrong,real); }
    function knownBump(kind,targetAlien){ return _ensureCog().knownBump(kind,targetAlien); }
    function markMate(observer,actor,kind){ return _ensureCog().markMate(observer,actor,kind); }
    function bodyWound(b){ return _ensureCog().bodyWound(b); }
    function takeBodyLoot(b){ return _ensureCog().takeBodyLoot(b); }
    function aiWantsLoot(a,b){ return _ensureCog().aiWantsLoot(a,b); }
    function bodyInfo(b){ return _ensureCog().bodyInfo(b); }
    function observeBody(a,v){ return _ensureCog().observeBody(a,v); }
    /* ---------------- 主循环 ---------------- */
    let last=0, lastDrawTs=0, rafId=0, DEAD=false;
    /* 固定逻辑步长（60Hz 确定性模拟）+ 可调帧率插值渲染（2026-12-21）：
       无论渲染档位是 30/60/90/120/144 或自动（原生刷新率），物理/碰撞/出刀/子弹/AI 均严格按 FIXED_DT 结算，
       渲染层按用户选择的帧率档位以 alpha = acc / FIXED_DT 插值绘制，调帧率只改变流畅度与功耗，不改变手感。 */
    const FRAME_MS=1000/60;
    const FIXED_DT=1/60;
    let acc=0;
    let FPS_CAP=0;
    try{
      const _rawSet=JSON.parse(localStorage.getItem('sk.settings.v1')||'{}');
      const _c=Number(_rawSet.fpsCap)|0;
      if([0,30,60,90,120,144].includes(_c))FPS_CAP=_c;
    }catch(_){}
    /* ---------------- 帧率仪表（2026-11-15，用户要求实时帧率） ----------------
       只统计**真正画出来**的帧：loop 里被 60fps 限流跳过的帧不计入 fps，
       所以读到的数字就是肉眼看到的帧率。
       绘 = draw() 自身耗时（JS 侧）；间隔 = 相邻两帧的实际间隔。
       间隔明显大于「绘」→ 瓶颈在合成/GPU/浏览器，不在 JS；两者接近 → 主线程真忙。
       主线程 % = 绘 / 间隔，约等于这个页面吃掉单核的比例（与任务管理器同口径）。 */
    const PERF_URL=/[?&]perf\b/.test(location.search);
    const FPS_KEY='rl_show_fps_v3';
    let _perfExplicit=false;
    try{
      if(localStorage.getItem(FPS_KEY)===null){
        localStorage.removeItem('sk_fps');
        localStorage.removeItem('rl_show_fps_v2');
        const _rawPerf=JSON.parse(localStorage.getItem('sk.settings.v1')||'{}');
        if(_rawPerf&&_rawPerf.fps===true){
          _rawPerf.fps=false;
          localStorage.setItem('sk.settings.v1',JSON.stringify(_rawPerf));
        }
        localStorage.setItem(FPS_KEY,'0');
        const _fpsChk=document.getElementById('set-fps');
        const _fpsVal=document.getElementById('set-fps-v');
        if(_fpsChk)_fpsChk.checked=false;
        if(_fpsVal)_fpsVal.textContent='关';
      }
      _perfExplicit=(localStorage.getItem(FPS_KEY)==='1');
    }catch(_){}
    const FPS={on:!TEST&&(PERF_URL||_perfExplicit),el:null,w0:0,n:0,paint:0,worst:0,lost:0,lastTs:0,hzN:0,hz0:0,hz:0,gaps:[]};
    function fpsHud(){
      if(FPS.el && FPS.el.isConnected)return FPS.el;
      const existing=document.getElementById('fps-hud');
      if(existing)return (FPS.el=existing);
      /* 固定左上角紧凑条：避开顶部居中比分条与右下角状态栏；
         z-index 高于 #v3-root(9999)，低于回放(10005)与设置(10010)。 */
      const d=document.createElement('div'); d.id='fps-hud';
      (document.body||document.documentElement).appendChild(d);
      return (FPS.el=d);
    }
    function fpsToggle(){
      FPS.on=!FPS.on;
      try{
        localStorage.setItem(FPS_KEY,FPS.on?'1':'0');
        localStorage.setItem('sk_fps',FPS.on?'1':'0');
      }catch(_){}
      const _fpsChk=document.getElementById('set-fps');
      const _fpsVal=document.getElementById('set-fps-v');
      if(_fpsChk)_fpsChk.checked=FPS.on;
      if(_fpsVal)_fpsVal.textContent=FPS.on?'开':'关';
      const e=fpsHud(); e.style.display=FPS.on?'block':'none';
      FPS.w0=0;FPS.n=0;FPS.paint=0;FPS.worst=0;FPS.lost=0;FPS.lastTs=0;FPS.gaps.length=0;
      toast(FPS.on?'帧率仪表：开 · 按 F8 关闭':'帧率仪表：关 · 按 F8 开启');
    }
    /* rAF 频率 = 屏幕当前刷新率（限流只少画，不影响 rAF 频率），用来判「每帧预算」 */
    function fpsRaf(ts){
      FPS.hzN++;
      if(!FPS.hz0)FPS.hz0=ts;
      else if(ts-FPS.hz0>=1000){ FPS.hz=Math.round(FPS.hzN*1000/(ts-FPS.hz0)); FPS.hzN=0; FPS.hz0=ts; }
    }
    function fpsTick(ts,paintMs){
      if(!FPS.on){ if(FPS.el)FPS.el.style.display='none'; return; }
      const e=fpsHud();
      if(global.SKMiniGame&&SKMiniGame.isOpen()){e.style.display='none';return;}
      e.style.display='block';
      const gap=FPS.lastTs?ts-FPS.lastTs:0; FPS.lastTs=ts;
      FPS.n++; FPS.paint+=paintMs;
      if(gap>0){
        if(gap>FPS.worst)FPS.worst=gap;
        FPS.gaps.push(gap);
        if(FPS.gaps.length>120)FPS.gaps.shift();
      }
      if(!FPS.w0)FPS.w0=ts;
      const win=ts-FPS.w0;
      if(win<500)return;
      const fps=FPS.n*1000/win;
      let lowFps=fps;
      if(FPS.gaps.length>=20){
        const sorted=FPS.gaps.slice().sort(function(a,b){return b-a;});
        const topN=Math.max(1,Math.ceil(sorted.length*0.01));
        let sumSlow=0;
        for(let i=0;i<topN;i++)sumSlow+=sorted[i];
        lowFps=1000/Math.max(0.1,sumSlow/topN);
      }else if(FPS.worst>0){
        lowFps=1000/Math.max(0.1,FPS.worst);
      }
      if(lowFps>fps)lowFps=fps;
      const col=fps>=55?SKPal.greenBright:(fps>=35?SKPal.sandBright:SKPal.red);
      const lowCol=lowFps>=55?SKPal.greenBright:(lowFps>=35?SKPal.sandBright:SKPal.red);
      e.innerHTML='<span style="color:'+col+'">'+fps.toFixed(0)+'</span> FPS · <span style="color:'+lowCol+'">LOW '+lowFps.toFixed(0)+'</span>';
      FPS.w0=ts;FPS.n=0;FPS.paint=0;FPS.worst=0;FPS.lost=0;
    }
    function _snapPrevPos(){
      if(!G||!G.agents)return;
      for(let i=0;i<G.agents.length;i++){
        const a=G.agents[i];
        a._px=a.x; a._py=a.y;
      }
      if(G.spect){ G.spect._px=G.spect.x; G.spect._py=G.spect.y; }
    }
    function separateAgents(dt){
      if(!G||!G.agents||G.designMode||G.tutorialMode)return;
      const MIN_D=0.56, gain=Math.min(1,dt*8)*0.5, MAX_PUSH=0.06;
      const n=G.agents.length;
      for(let i=0;i<n;i++){
        const a=G.agents[i];
        if(!a.alive||a.downed||a.detained)continue;
        for(let j=i+1;j<n;j++){
          const b=G.agents[j];
          if(!b.alive||b.downed||b.detained)continue;
          let dx=b.x-a.x, dy=b.y-a.y;
          let d=Math.hypot(dx,dy);
          if(d>=MIN_D)continue;
          /* 2026-12-31 护送：双方 AI 都在沿路径排队通过窄道时不做横向分离推挤，
             避免在仓库货架 0.8 米窄缝互相顶偏挤出可行走格、堵死门口（玩家不参与该豁免）。
             2027-01-01 推广到全部非经典模式（热点/爆破/乱斗/生化）：实测爆破两人在门口对向顶死 39s、
             生化两只僵尸同点互顶 5s+ 原地不动——同为 AI 且都在走路径时允许互相穿过，只做静态几何碰撞。 */
          if(a!==G.me&&b!==G.me&&a.path&&a.path.length&&b.path&&b.path.length&&(G.extMode||G.brawlMode||G.bioMode))continue;
          /* 隔着关闭的门或墙体时绝不互相推挤，杜绝门口/墙角挤穿模 */
          if(doorBlockedSegment(a.x,a.y,b.x,b.y)||!losWalls(a.x,a.y,b.x,b.y))continue;
          if(d<1e-4){ dx=((i*7+j*13)%11-5)*0.01||0.01; dy=((i*11+j*5)%11-5)*0.01||0.01; d=Math.hypot(dx,dy); }
          const push=Math.min(MAX_PUSH,(MIN_D-d)*gain);
          const ux=dx/d*push, uy=dy/d*push;
          const ax=a.x-ux, ay=a.y-uy;
          const bx=b.x+ux, by=b.y+uy;
          if(moveOk(ax,ay)&&moveOk((a.x+ax)/2,(a.y+ay)/2)&&!doorBlockedSegment(a.x,a.y,ax,ay)&&losWalls(a.x,a.y,ax,ay)){ a.x=ax; a.y=ay; }
          if(moveOk(bx,by)&&moveOk((b.x+bx)/2,(b.y+by)/2)&&!doorBlockedSegment(b.x,b.y,bx,by)&&losWalls(b.x,b.y,bx,by)){ b.x=bx; b.y=by; }
        }
      }
    }
    function loop(ts){
      if(DEAD)return;
      rafId=requestAnimationFrame(loop);
      if(FPS.on)fpsRaf(ts);
      if(!last){ last=ts; _snapPrevPos(); }
      const frameDt=Math.min(0.1,Math.max(0,(ts-last)/1000||0));
      last=ts;
      /* BUG-03：暂停或任意覆层打开期间统一清空玩家蓄力态，恢复后松键不会投出实弹 */
      if(G&&G.me&&G.me._nadeCharge&&_throwUiBlocked())G.me._nadeCharge=null;
      if(!G.paused&&!G.over&&!G.meet&&!G.inspect){
        acc+=frameDt;
        let steps=0;
        /* 防死亡螺旋（Gaffer「Fix Your Timestep」业界实践）：单步逻辑平均耗时 >8ms 时限制单渲染帧最多补 2 步，
           避免掉帧 → 补 4 次重 AI 逻辑 → 更掉帧的正反馈雪崩；正常机器仍保持 60Hz 全速固定步长。 */
        const maxSteps=(loop._updMs||0)>8?2:4;
        const u0=performance.now();
        while(acc>=FIXED_DT&&steps<maxSteps){
          _snapPrevPos();
          update(FIXED_DT);
          separateAgents(FIXED_DT);
          acc-=FIXED_DT;
          steps++;
        }
        if(steps>0){ const us=(performance.now()-u0)/steps; loop._updMs=loop._updMs?(loop._updMs*0.8+us*0.2):us; }
        if(acc>=FIXED_DT)acc=0;
        G._interpAlpha=Math.max(0,Math.min(1,acc/FIXED_DT));
      }else{
        acc=0;
        _snapPrevPos();
        if(G)G._interpAlpha=1;
        if(global.SKTouch) SKTouch.sync(G);
      }
      const capMs=FPS_CAP>0?(1000/FPS_CAP):0;
      if(capMs>0&&lastDrawTs&&(ts-lastDrawTs)<capMs-1.5)return;
      const drawDt=lastDrawTs?Math.min(0.1,Math.max(0,(ts-lastDrawTs)/1000)):frameDt;
      lastDrawTs=ts;
      const t0=performance.now();
      draw(G.paused?0:drawDt);
      if(FPS.on)fpsTick(ts,performance.now()-t0);
    }
    
    /* 被跟随恐慌感知：跟随判定 = 对方在本体 followRadius(5) 米内、且其移动朝向本体。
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
    function saveTutCheckpoint(){
      if(!G||!G.me)return;
      const me=G.me;
      G.tutCheckpoint={
        qual:me.qual|0, qualPending:me.qualPending|0, medkit:me.medkit|0, bullet:me.bullet|0,
        knife:me.knife|0, knifeCD:me.knifeCD||0, pipeCD:me._pipeCD||0, sabUsed:!!me.sabUsed,
        prog:G.prog|0, lightState:G.lightState|0, powerFixed:!!G.powerFixed,
        medbotDead:!!G.medbotDead, medbotLeft:G.medbotLeft|0
      };
    }
    function restoreTutCheckpoint(){
      if(!G||!G.me||!G.tutCheckpoint)return;
      const me=G.me, cp=G.tutCheckpoint;
      me.qual=cp.qual; me.qualPending=cp.qualPending; me.medkit=cp.medkit; me.bullet=cp.bullet;
      me.knife=cp.knife; me.knifeCD=cp.knifeCD; me._pipeCD=cp.pipeCD; me.sabUsed=cp.sabUsed;
      me.rushT=0; me.redT=0; me.pipeRushT=0; me.stunT=0; me.doing=0; me._doing=null;
      me.path=null; me.moving=false;
      if(G.drag!=null)releaseDrag();
      G.prog=cp.prog; G.lightState=cp.lightState; G.powerFixed=cp.powerFixed;
      G.medbotDead=cp.medbotDead; G.medbotLeft=cp.medbotLeft; G.medbotCD=0; G.medbotT=0;
      refreshLight();
      if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){
        G._fireHeld=false;
        G._econTickSeq=0;
        G._lastRifleShotSfxMs=0;
        for(const ag of G.agents){
          if(G.brawlMode&&!G.bioMode&&ag.alien)continue;
          SKWeaponEcon.initAgent(G,ag,{resetCredits:true});
        }
      }
      if(G.extMode&&extImpl&&extImpl.init){
        extImpl.init(_extCtx(),MODE_OPTS_WANT||{});
      }
      syncHud();
    }
    /* 战绩统计通用入口（全模式共用） */
    function ensureStat(a){
      if(!a)return null;
      if(!a._stat)a._stat={score:0,k:0,d:0,a:0,dmg:0,dmgVip:0,dmgGuard:0,dmgVipShield:0,dmgGuardShield:0,infect:0,revive:0,crate:0,task:0,search:0,sab:0,voteOk:0,voteBad:0,ult:0,survive:0};
      return a._stat;
    }
    /* 护送模式统一受击入口：1) 护卫在光环内回血时受击打断回血（重置 3 秒连续计时与每秒累计）；
       2) 按目标类型记对博士伤害 / 对护卫伤害——仅真实扣除本体血量的有效伤害，护盾吸收不计入 */
    function noteDmgDealt(attacker,victim,amt){
      if(!attacker||!victim||!(amt>0))return;
      if(!G||G.extMode!=='escort')return;
      if(!victim.alien&&!victim._isVip){
        victim._auraHealT=0;
        victim._auraHealAcc=0;
      }
      if(attacker===victim||!!attacker.alien===!!victim.alien)return;
      const st=ensureStat(attacker); if(!st)return;
      if(victim._isVip)st.dmgVip=(st.dmgVip||0)+amt;
      else if(!victim.alien)st.dmgGuard=(st.dmgGuard||0)+amt;
    }
    /* 护送模式护盾吸收独立记账：只记到 *Shield 字段（界面用括号展示），不计入 dmg/dmgVip/dmgGuard 有效伤害 */
    function noteDmgAbsorbed(attacker,victim,amt){
      if(!attacker||!victim||!(amt>0))return;
      if(!G||G.extMode!=='escort')return;
      if(attacker===victim||!!attacker.alien===!!victim.alien)return;
      const st=ensureStat(attacker); if(!st)return;
      if(victim._isVip)st.dmgVipShield=(st.dmgVipShield||0)+amt;
      else if(!victim.alien)st.dmgGuardShield=(st.dmgGuardShield||0)+amt;
    }
    /* 战绩显示格式：有效伤害 + 括号内护盾吸收（护盾吸收不计入有效伤害；无吸收时不显示括号） */
    function fmtEscDmg(eff,abs){
      const e=Math.max(0,Math.floor(eff||0)), a=Math.max(0,Math.floor(abs||0));
      return a>0?(e+' ('+a+')'):String(e);
    }
    function recordAssistDmg(attacker,victim){
      if(!attacker||!victim||attacker===victim)return;
      if(!G.ffaMode&&!!attacker.alien===!!victim.alien)return;
      victim._assistLog=victim._assistLog||{};
      victim._assistLog[attacker.i]={t:performance.now(),alien:!!attacker.alien};
    }
    function grantAssists(victim,killer){
      if(!victim||!victim._assistLog)return 0;
      const now=performance.now();
      const winMs=10000;
      const aPts=(G&&(G.extMode==='control'||G.extMode==='demolition')&&SKSanity.SCORE&&SKSanity.SCORE.controlAssist!=null)
        ? SKSanity.SCORE.controlAssist
        : ((SKSanity.SCORE&&SKSanity.SCORE.assist)||3);
      let count=0;
      for(const k in victim._assistLog){
        const idx=parseInt(k,10);
        if(killer&&idx===killer.i)continue;
        const rec=victim._assistLog[k];
        if(!rec||(now-rec.t)>winMs)continue;
        const as=G.agents&&G.agents[idx];
        if(!as||as===victim)continue;
        if(!G.ffaMode&&!!as.alien===!!victim.alien)continue;
        addStat(as,aPts,'a',1);
        if(!G.spectMode&&as===G.me)pushCombatFeedback('hit','助攻 '+victim.name+fmtPts(aPts),SKPal.sand);
        count++;
      }
      victim._assistLog=null;
      return count;
    }
    function addStat(a,pts,field,n){
      const st=ensureStat(a);
      if(!st)return;
      if(pts){
        /* 积分×3 与可消费积分 _credits 仅限开启积分商店的模式；护送模式只按原始分记入结算榜分 */
        if(G&&global.SKWeaponEcon&&SKWeaponEcon.isShopEnabled(G)){
          if(pts>0){
            const gained=SKWeaponEcon.awardScore(G,a,pts,field||'score');
            st.score=(st.score||0)+(gained>0?gained:Math.round(pts*3));
          }else{
            const mul=(SKWeaponEcon.getConfig&&SKWeaponEcon.getConfig().shop&&SKWeaponEcon.getConfig().shop.scoreMul)||3;
            st.score=(st.score||0)+Math.round(pts*mul);
          }
        }else{
          st.score=(st.score||0)+pts;
        }
      }
      if(field)st[field]=(st[field]||0)+(n==null?1:n);
    }
    /* 人鬼大战 & 生化模式已解耦至 js/modes/brawl-bio.js#SKBrawlBio（薄委托入口） */
    let _brawlBio = null;
    function _ensureBrawlBio(){
      if(_brawlBio)return _brawlBio;
      _brawlBio = global.SKBrawlBio.create({
        getG:()=>G, M, SND, randIn, addStat, setAct, toast, banner, shotAimAng,
        playerAudibleAt, losNow, free, doorBlockedSegment, coverBlocksRay, applyBrawlKnifeHit,
        roomNameById, roomIdAt, endGame, aiCanSee, walkTo, stepMove, moveSpeed,
        knife, throwKnife, nearPipe, pipeOpts, hear, pathClear, tickDoing,
        dirAng, fireShot, kAtk, kSht, pushKillFeed,
        applyKnockback, pushDmgPopup, markDownedVisual, triggerHitFeedback, emitWallImpact
      });
      return _brawlBio;
    }
    function brawlSupplyTopUp(list,total,evo){ return _ensureBrawlBio().brawlSupplyTopUp(list,total,evo); }
    function _brawlHumanBulletRegenSec(a){ return _ensureBrawlBio()._brawlHumanBulletRegenSec(a); }
    function _brawlHumanBulletMax(a){ return _ensureBrawlBio()._brawlHumanBulletMax(a); }
    function _bioZombieHpMax(a){ return _ensureBrawlBio()._bioZombieHpMax(a); }
    function _bioZombieEvoGain(a,amount){ return _ensureBrawlBio()._bioZombieEvoGain(a,amount); }
    function bioInfectVictim(killer,v,vang){ return _ensureBrawlBio().bioInfectVictim(killer,v,vang); }
    function ultHumanSlash(a){ return _ensureBrawlBio().ultHumanSlash(a); }
    function startUltBurst(a,ang){ return _ensureBrawlBio().startUltBurst(a,ang); }
    function throwBioHeroGrenade(a,tx,ty){ return _ensureBrawlBio().throwBioHeroGrenade(a,tx,ty); }
    function brawlHumanEvoGain(a,amount){ return _ensureBrawlBio().brawlHumanEvoGain(a,amount); }
    function brawlDropAmmoPack(victim){ return _ensureBrawlBio().brawlDropAmmoPack(victim); }
    function _brawlAlienTier1(a){ return _ensureBrawlBio()._brawlAlienTier1(a); }
    function _brawlAlienEvolved(a){ return _ensureBrawlBio()._brawlAlienEvolved(a); }
    function brawlAlienDash(a){ return _ensureBrawlBio().brawlAlienDash(a); }
    function brawlTick(dt){ return _ensureBrawlBio().brawlTick(dt); }
    function brawlAiTick(a,dt){ return _ensureBrawlBio().brawlAiTick(a,dt); }
    function bioPlayerThrowGrenade(me){ return _ensureBrawlBio().playerThrow(me); }
    function tutTick(dt){
      if(!G||!G.tutorialMode||!G.me)return;
      const me=G.me,st=G.tutStage|0;
      const pool=G.agents.filter(a=>a!==me).slice(0,4);
      const n1=pool[0],n2=pool[1],n3=pool[2],n4=pool[3];
      const moveNpc=(a,tx,ty,spd)=>{
        if(!a||!a.alive||a.downed)return false;
        if(Math.hypot(tx-a.x,ty-a.y)<0.45){a.moving=false;a.path=null;return true;}
        if(!a.path||!a.path.length||(a._repathT=(a._repathT||0)+dt)>=0.25){a._repathT=0;walkTo(a,tx,ty);}
        stepMove(a,dt,spd||moveSpeed(a));
        return false;
      };
      if(G.tutorialTrack==='alien'){
        if(st===1){
          G.tutStage1T=(G.tutStage1T||0)+dt;
          if(roomIdAt(me.x,me.y)==='warehouse')G.tutEnteredWh=true;
          if(n1&&n1.alive&&!n1.downed&&(G.tutEnteredWh||Math.hypot(n1.x-me.x,n1.y-me.y)<10)){
            if(!G.tutPreyCorner){
              if(moveNpc(n1,69.5,12.5,moveSpeed(n1)))G.tutPreyCorner=true;
            }else{
              moveNpc(n1,70.5,5.5,moveSpeed(n1));
            }
          }
          if(n1&&(n1.downed||!n1.alive))G.tutKilledWh=true;
          else if(n1)G.tutTarget={x:n1.x,y:n1.y,noRing:true,label:'追杀仓库落单目标'};
          const exits=[
            {a:n2,t:0.2,x:36.8,y:30.0},
            {a:n3,t:2.0,x:69.4,y:30.0},
            {a:n4,t:3.8,x:36.8,y:31.2},
          ];
          for(const ex of exits){
            const w=ex.a; if(!w||!w.alive||G.tutStage1T<ex.t)continue;
            if(!w._tutExited){
              if(moveNpc(w,ex.x,ex.y,moveSpeed(w)))w._tutExited=true;
            }else{
              const bx=w._tutDir?66:38;
              if(moveNpc(w,bx,33,moveSpeed(w)*0.85))w._tutDir=!w._tutDir;
            }
          }
          if(G.tutKilledWh){
            const pipe=M.pipes.find(q=>q.room==='warehouse');
            if(pipe)G.tutTarget={x:pipe.x,y:pipe.y,label:'钻进右侧管道逃往引擎！'};
            if(isRoomTag(roomIdAt(me.x,me.y),'engine')){G.tutUsedPipe1=true;return;}
            const seen=[n2,n3,n4].some(w=>w&&w.alive&&roomIdAt(w.x,w.y)==='warehouse'&&aiCanSee(w,me.x,me.y,12));
            if(seen){
              toast('还有船员留在仓库里看到了你！已重置回门口重来');
              restoreTutCheckpoint();
              me.x=36.8;me.y=15.8;
              G.tutKilledWh=false;G.tutEnteredWh=false;G.tutPreyCorner=false;G.tutStage1T=0;
              if(n1){n1.alive=true;n1.downed=false;n1.draggedBy=null;n1.x=38;n1.y=8.5;n1.path=null;n1.deathCause=null;}
              if(n2){n2.x=41;n2.y=9;n2.path=null;}
              if(n3){n3.x=60;n3.y=11;n3.path=null;}
              if(n4){n4.x=43;n4.y=11;n4.path=null;}
              G.tutTarget={x:38,y:8.5,noRing:true,label:'等 3 名船员陆续走出两侧通道后，追杀目标并钻管道'};
            }
          }
        }else if(st===3){
          if((me._fakeCD||0)>0)G.tutFakeDone=true;
          const wpts=[[26,51],[40,51],[28,58],[41,58]];
          [n1,n2,n3,n4].forEach((npc,idx)=>{
            if(!npc||!npc.alive)return;
            if(!npc._tutWp)npc._tutWp=0;
            const wp=(idx===0&&roomIdAt(me.x,me.y)==='ecosys')?[me.x,me.y]:wpts[(npc._tutWp+idx)%wpts.length];
            if(moveNpc(npc,wp[0],wp[1],moveSpeed(npc)))npc._tutWp=(npc._tutWp+1)%wpts.length;
          });
        }else if(st===4){
          if(G.lightState===2){
            G.tutTarget={x:62.5,y:56.5,label:'全船已变黑！按 [X] 把尸体拖入右下暗角藏好'};
            if(n3&&n3.draggedBy==null&&n3.bodyX>=60.5&&n3.bodyY>=54.5)G.tutHidBody=true;
            G.tutPowerDelay=(G.tutPowerDelay||0)+dt;
            if(n1&&G.tutPowerDelay>0.8)moveNpc(n1,me.x,me.y,moveSpeed(n1)*0.8);
            if(n2&&G.tutPowerDelay>2.0)moveNpc(n2,me.x,me.y,moveSpeed(n2)*0.8);
          }else{
            if(n1&&n1.alive)if(moveNpc(n1,n1._tutDir?48:41,54,moveSpeed(n1)))n1._tutDir=!n1._tutDir;
            if(n2&&n2.alive)if(moveNpc(n2,n2._tutDir?40:46,55,moveSpeed(n2)))n2._tutDir=!n2._tutDir;
          }
        }else if(st===5){
          if(roomIdAt(me.x,me.y)!=='power')G.tutLeftPower=true;
          if(!G.tutLeftPower&&n2&&n2.alive){
            if(moveNpc(n2,n2._tutDir?50:44,54,moveSpeed(n2)))n2._tutDir=!n2._tutDir;
          }
          if(G.tutLeftPower&&!G.tutBreakerRestored&&n2){
            const br=M.facility.find(f=>f.kind==='breaker');
            if(br&&moveNpc(n2,br.x,br.y,moveSpeed(n2))){
              G.tutBreakerRestored=true;
              if(G.lightState===2)pullBreaker(n2);
              toast('预设人机合上配电室电闸 · 全船恢复灯光！');
            }
          }else if(G.tutBreakerRestored&&n2&&n2.alive){
            moveNpc(n2,me.x,me.y,moveSpeed(n2)*0.75);
          }
        }else if(st===6){
          if(!G.tutDraggedOut){
            G.tutAlien6T=Math.max(0,(G.tutAlien6T||0)-dt);
            if(n1&&n1.draggedBy===me.i&&Math.hypot(n1.x-76,n1.y-84)>=2.6){
              G.tutDraggedOut=true;
              toast('成功打断无人机救援！快钻医疗间管道逃回中央会议室');
              const pipe=M.pipes.find(q=>q.room==='med');
              if(pipe)G.tutTarget={x:pipe.x,y:pipe.y,label:'钻医疗间管道回中央会议室'};
            }else if(!n1||!n1.downed||G.tutAlien6T<=0){
              toast('超时未能拖开伤员，无人机已完成救援！重置医疗间门口重来');
              restoreTutCheckpoint();
              me.x=64.5;me.y=84;
              G.tutAlien6T=20;G.tutDraggedOut=false;
              if(n1){n1.alive=true;n1.downed=true;n1.draggedBy=null;n1.searched=false;n1.medkit=0;n1.qual=0;n1.x=76;n1.y=84;}
            }
          }else{
            const pipe=M.pipes.find(q=>q.room==='med');
            if(pipe)G.tutTarget={x:pipe.x,y:pipe.y,label:'钻医疗间管道回中央会议室'};
          }
        }
      }else if(G.tutorialTrack==='alien_medbot'){
        const mb=G.bots&&G.bots.medbot;
        if(mb&&!G.medbotDead)G.tutTarget={x:mb.x,y:mb.y,noRing:true,label:'靠近医疗无人机按 [Q] 出刀击毁'};
      }else if(G.tutorialTrack==='alien_secbot'){
        const sb=G.bots&&G.bots.secbot;
        if(st===1){
          if(n1&&n1.alive&&!n1.downed){
            if(moveNpc(n1,n1._tutDir?108.5:98.5,n1._tutDir?75.0:72.0,moveSpeed(n1)*0.75))n1._tutDir=!n1._tutDir;
            G.tutTarget={x:n1.x,y:n1.y,noRing:true,label:'避开保安扇形视野，用刀 [Q] 击倒游荡船员'};
          }else if(n1&&(n1.downed||!n1.alive)&&!G.secCatch&&!me.detained){
            G.tutSecCheckT=(G.tutSecCheckT||0)+dt;
            if(G.tutSecCheckT>=0.6)G.tutSecStage1Ok=true;
          }
        }else if(st===2){
          if(n2&&n2.alive&&!n2.downed){
            if(moveNpc(n2,n2._tutDir?98.5:108.5,n2._tutDir?74.5:71.5,moveSpeed(n2)*0.75))n2._tutDir=!n2._tutDir;
            G.tutTarget={x:n2.x,y:n2.y,noRing:true,label:'避开保安扇形视野，用枪 [空格] 击倒游荡船员'};
          }else if(n2&&(n2.downed||!n2.alive)&&!G.secCatch&&!me.detained){
            G.tutSecCheckT=(G.tutSecCheckT||0)+dt;
            if(G.tutSecCheckT>=0.6)G.tutSecStage2Ok=true;
          }
        }else if(st===3){
          if(sb&&!G.secbotDead)G.tutTarget={x:sb.x,y:sb.y,noRing:true,label:'绕后避开保安机器人扇形视野，按 [Q] 刀掉它'};
        }
        if(me.detained){
          G.tutDetainWait=(G.tutDetainWait==null?0.8:G.tutDetainWait-dt);
          if(G.tutDetainWait<=0){
            G.tutDetainWait=null;
            toast('被保安机器人逮捕关押！本关失败，重置回军械库门口重来');
            restoreTutCheckpoint();
            me.detained=false;me.detainedT=0;G.secCatch=null;G.secbotUses=0;G.secbotT=0;G.pendingCrime=null;
            G.tutSecCheckT=0;G.tutSecStage1Ok=false;G.tutSecStage2Ok=false;
            me.x=97;me.y=71;
            if(G.bots&&G.bots.secbot){G.bots.secbot.x=105.5;G.bots.secbot.y=69.4;G.bots.secbot.ang=0;G.bots.secbot.path=null;}
            if(st===1&&n1){n1.alive=true;n1.downed=false;n1.x=101;n1.y=74;n1.path=null;}
            if(st===2&&n2){n2.alive=true;n2.downed=false;n2.x=106;n2.y=74;n2.path=null;}
          }
        }else{G.tutDetainWait=null;}
      }else if(G.tutorialTrack==='self_revive'){
        if(st===2){
          if(!G.tutSelfRevHit&&n1&&n1.alive){
            if(moveNpc(n1,me.x,me.y,moveSpeed(n1)*1.1)&&Math.hypot(n1.x-me.x,n1.y-me.y)<=1.45){
              G.tutSelfRevHit=true;
              me.downed=true;me.downAt=G.t;me.path=null;me.moving=false;
              if(SND)SND.knife();
              toast('被内鬼击倒！快按 [F] 自救，人机正在赶来，被拖走就失败了！');
            }
          }else if(G.tutSelfRevHit&&me.downed){
            if(n1&&n1.alive)moveNpc(n1,78,70,moveSpeed(n1));
            if(n2&&n2.alive){
              moveNpc(n2,me.x,me.y,moveSpeed(n2)*0.48);
              if(Math.hypot(n2.x-me.x,n2.y-me.y)<=1.35){
                toast('人机赶到把你拖走了，自救被打断！教程失败，重置重来');
                restoreTutCheckpoint();
                me.downed=false;me.downAt=0;me.draggedBy=null;me.x=75;me.y=84;
                G.tutSelfRevHit=false;
                if(n1){n1.x=78;n1.y=79;n1.path=null;}
                n2.x=78;n2.y=58;n2.path=null;
              }
            }
          }
        }
      }else{
        if(st===3){
          if(n1&&n1.searched){
            G.tutSearched3=true;
            G.tutTarget={x:75,y:84,label:'按 [X] 把伤员拖进医疗间，由残电无人机救起'};
          }
        }else if(st===4){
          if((me.medkit|0)>=1&&n2)G.tutTarget={x:n2.x,y:n2.y,label:'无人机电量耗尽！带医疗包去上方走廊按 [F] 救人'};
        }else if(st===5){
          if(n3&&n3.alive&&!n3.downed){
            const tx=n3._tutDir?106.5:100.5;
            if(moveNpc(n3,tx,68.0,moveSpeed(n3)*0.85))n3._tutDir=!n3._tutDir;
          }
          if((me.bullet|0)>=1&&n3)G.tutTarget={x:n3.x,y:n3.y,noRing:true,label:'瞄准开阔地的内鬼靶子按 [空格] 开枪击倒'};
        }else if(st===6&&G.tutorialChase){
          if(G.tutHitWait>0){
            G.tutHitWait-=dt;
            if(G.tutHitWait<=0){
              G.tutHitWait=0;
              toast('被内鬼刀到了！已重置回娱乐室门口，再试一次躲避 6 秒');
              restoreTutCheckpoint();
              me.downed=false;me.downAt=0;me.killedBy=null;me.woundCause=null;
              me.x=103;me.y=60.2;
              n4.x=109;n4.y=53;n4.path=null;n4.knife=1;n4.knifeCD=0;
              G.tutChaseT=0;
            }
            return;
          }
          if(roomIdAt(me.x,me.y)==='fun'){
            G.tutTarget=null;
            G.tutChaseT=(G.tutChaseT||0)+dt;
          }
          if(n4&&n4.alive&&!n4.downed){
            moveNpc(n4,me.x,me.y,moveSpeed(n4)*0.82);
            if(Math.hypot(n4.x-me.x,n4.y-me.y)<=1.45){
              knife(n4,me);
              G.tutHitWait=1.4;
            }
          }
        }else if(st===7){
          if(!G.tutEnteredCam&&roomIdAt(me.x,me.y)==='cam'){
            G.tutEnteredCam=true;
            if(n4){n4.sabUsed=false;damageRoom(n4,'cam',null,false);}
            toast('监控室突发故障！内鬼已逃往中央会议室，先修好故障');
          }
          if(G.tutEnteredCam&&n4){
            if(!G.tutCamKillerInBridge){
              if(roomIdAt(n4.x,n4.y)==='cam'&&n4.x>97.5){n4.x=95;n4.y=32;n4.path=null;}
              if(moveNpc(n4,62,33,moveSpeed(n4)))G.tutCamKillerInBridge=true;
            }else{
              const bx=G.tutCamPatrolDir?62:44;
              if(moveNpc(n4,bx,33,moveSpeed(n4)*0.85))G.tutCamPatrolDir=!G.tutCamPatrolDir;
            }
          }
          if(G.tutEnteredCam&&G.dmg.every(d=>d.room!=='cam')&&!(G.roomOut&&G.roomOut.cam>0))G.tutFixedCam=true;
          if(G.tutEnteredCam&&(me.tIdx|0)>=1)G.tutTaskCam=true;
          if(G.tutEnteredCam&&G.camView)G.tutSawCam=true;
          if(G.tutEnteredCam){
            if(!G.tutFixedCam){
              const dm=G.dmg.find(d=>d.room==='cam');
              if(dm)G.tutTarget={x:dm.x,y:dm.y,label:'[E] 修复监控室故障'};
            }else if(!G.tutTaskCam){
              const pt=M.points[me.tasks[me.tIdx]];
              if(pt)G.tutTarget={x:pt.x,y:pt.y,label:'[E] 完成监控室高难任务'};
            }else if(!G.tutSawCam){
              const mon=M.facility.find(f=>f.kind==='monitor');
              if(mon)G.tutTarget={x:mon.x,y:mon.y,label:'按 [E] 查看监控台'};
            }
          }
        }else if(st===8){
          if(n3)G.tutTarget={x:n3.x,y:n3.y,label:'前往走廊尸体旁按 [R] 报告并完成会议'};
        }
      }
    }
    function update(dt){
      global.__SK_LOGIC_STEP__=(global.__SK_LOGIC_STEP__||0)+1;
      /* 所有模式通用开局准备期（默认 3s）：世界、计时、夜钟、AI、翻页与结算全部冻结，原地待命；
         倒计时归零即开战。热点模式自己的 openT 准备期走 control.tick，这里不重复；仿真不演准备期。 */
      if(G.prepT>0){
        if(G.simMode){ G.prepT=0; }
        else{
          G.prepT=Math.max(0,G.prepT-dt);
          /* SKClock 相位整体顺延，准备期不吃夜钟/全场计时 */
          if(G.phase){ G.phase.startedAt+=dt*1000; G.phase.endsAt+=dt*1000; }
          if(G.prepT<=0){
            if(!G.spectMode) toast('准备结束 · 开战');
            logEvent('prep_end',{});
            if(G.pendingPreMeet){
              G.pendingPreMeet=false;
              try{ openMeeting('pre',null,null); }catch(_){}
            }
          }
          syncHud();
          return;
        }
      }
      /* 设计者纯净模式（2026-11-09）：世界不自己演化 —— 夜钟不走、AI 不动、不开会、
         不结算、不录回放帧；但设计者亲手按出来的东西照常结算
         （站桩 doing / tickActs、故障 dmgTick 倒计时、断电与门、小游戏）。 */
      const DZ=!!G.designMode;
      if(!DZ)roomOutTick(dt);
      if(!DZ)supplyCDTick(dt);
      doorTick(dt);
      if(!DZ&&G.extMode!=='demolition')botTick(dt);
      /* 计时：正常对局交给 SKClock；批量模拟用 simT 推进，避免真实时间阻塞 */
      if(G.simMode){
        G.simT=Math.max(0,(G.simT==null?NIGHT:G.simT)-dt);
        G.t=G.simT;
      }else if(G.tutorialMode){
        G.t=NIGHT;
      }else if(!DZ){
        if(!G.phase) G.phase=SKClock.newPhase('night',performance.now(),NIGHT*1000);
        G.t=SKClock.remaining(G.phase,performance.now())/1000;
      }
      if(!DZ){
        G.playT=(G.playT||0)+dt;
        /* AI 瞄准滞后真源：记录每个单位近 0.5s 的位置轨迹（仅采样，不改动任何移动/碰撞判定） */
        for(let _pi=0;_pi<G.agents.length;_pi++){
          const _pa=G.agents[_pi]; if(!_pa)continue;
          const _ph=_pa._posHist||(_pa._posHist=[]);
          _ph.push({t:G.playT,x:_pa.x,y:_pa.y});
          while(_ph.length>24||(_ph.length>2&&_ph[0].t<G.playT-0.5))_ph.shift();
        }
        G._frameAcc=(G._frameAcc||0)+dt;
        if(G._frameAcc>=FRAME_DT){G._frameAcc=0;recordFrame();}
      }
      const me=G.me;
      /* 故障：40 秒倒计时（只在夜里 update 里走），到点未修扣 3 分 */
      dmgTick(dt);
      if(!G.spectMode)sabTick();
      /* 被擒 / 倒下 / 死亡时立刻退出监控台、地道与破坏选择，避免卡在遮罩里 */
      if(!G.spectMode&&G.camView&&(!me.alive||me.downed||me.detained))closeCams(true);
      if(!G.spectMode&&G.wheel&&(!me.alive||me.downed||me.detained))closeWheel(true);
      if(!G.spectMode&&G.pipePick&&(!me.alive||me.downed||me.detained))closePipePick(true);
      const _ghostSabOk=!!(me.ghost&&me.alien&&!G.alienGhostSabUsed);
      if(!G.spectMode&&!DZ&&G.sabPick&&((!me.alive&&!_ghostSabOk)||me.downed||me.detained||!me.alien||(me.alive&&me.sabUsed)))closeSabPick(true);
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
      const _tj=global.SKTouch&&SKTouch.getJoy();
      /* 开局准备期：玩家原地待命（清空路径；摇杆 / WASD / 点地移动全部忽略） */
      const _prepFreeze=_ctrlPrepActive();
      if(_prepFreeze&&me){me.path=null;me.moving=false;}
      if(!_prepFreeze&&_tj&&!G.spectMode&&((DZ)||(me.alive&&!me.downed&&!me.detained)||(!me.alive&&me.ghost))){
        if(me.doing>0){me.doing=0;me._doing=null;}
        /* 平滑贴墙滑行：依次试 0.44 / 0.22 / 0.10 步长与单轴贴墙；仍被圆桌/柱子/门框斜角挡住时，
           尝试 ±28° / ±55° 切向滑行，避免蹭到半格边缘就卡停 */
        let moved=false;
        for(const step of [0.44, 0.22, 0.10]){
          const tx=me.x+_tj.vx*step, ty=me.y+_tj.vy*step;
          if(freeFly(me)||(moveOk(tx,ty)&&moveOk((me.x+tx)*0.5,(me.y+ty)*0.5))){ me.path=[[tx,ty]]; moved=true; break; }
          if(Math.abs(_tj.vx)>0.15&&moveOk(tx,me.y)&&moveOk((me.x+tx)*0.5,me.y)){ me.path=[[tx,me.y]]; moved=true; break; }
          if(Math.abs(_tj.vy)>0.15&&moveOk(me.x,ty)&&moveOk(me.x,(me.y+ty)*0.5)){ me.path=[[me.x,ty]]; moved=true; break; }
        }
        if(!moved&&!freeFly(me)){
          const baseAng=Math.atan2(_tj.vy,_tj.vx);
          const mag=Math.min(1,Math.hypot(_tj.vx,_tj.vy));
          for(const off of [0.49,-0.49,0.96,-0.96]){
            const a=baseAng+off, tx=me.x+Math.cos(a)*0.18*mag, ty=me.y+Math.sin(a)*0.18*mag;
            if(moveOk(tx,ty)){ me.path=[[tx,ty]]; moved=true; break; }
          }
        }
        if(!moved) me.path=null;
        if(Math.abs(_tj.vx)>Math.abs(_tj.vy)) me.dir=_tj.vx>0?'right':'left'; else me.dir=_tj.vy>0?'down':'up';
        me._faceAng=Math.atan2(_tj.vy,_tj.vx);
      }
      if(!_prepFreeze&&!_tj&&CONTROL_MODE==='wasd'&&!G.spectMode&&((DZ)||(me.alive&&!me.downed&&!me.detained)||(!me.alive&&me.ghost))){
        const wx=(WASD.d?1:0)-(WASD.a?1:0), wy=(WASD.s?1:0)-(WASD.w?1:0);
        if(wx||wy){
          if(me.doing>0){me.doing=0;me._doing=null;}
          const ml=Math.hypot(wx,wy)||1, vx=wx/ml, vy=wy/ml;
          let moved=false;
          for(const step of [0.44,0.22,0.10]){
            const tx=me.x+vx*step, ty=me.y+vy*step;
            if(freeFly(me)||(moveOk(tx,ty)&&moveOk((me.x+tx)*0.5,(me.y+ty)*0.5))){me.path=[[tx,ty]];moved=true;break;}
            if(Math.abs(vx)>0.15&&moveOk(tx,me.y)&&moveOk((me.x+tx)*0.5,me.y)){me.path=[[tx,me.y]];moved=true;break;}
            if(Math.abs(vy)>0.15&&moveOk(me.x,ty)&&moveOk(me.x,(me.y+ty)*0.5)){me.path=[[me.x,ty]];moved=true;break;}
          }
          if(!moved&&!freeFly(me)){
            const baseAng=Math.atan2(vy,vx);
            for(const off of [0.49,-0.49,0.96,-0.96]){
              const aa=baseAng+off, tx=me.x+Math.cos(aa)*0.18, ty=me.y+Math.sin(aa)*0.18;
              if(free(tx,ty)){me.path=[[tx,ty]];moved=true;break;}
            }
          }
          if(!moved)me.path=null;
          me._wasdMoving=true;
          me._wasdAng=Math.atan2(vy,vx);
        }else if(me._wasdMoving){
          me.path=null;me.moving=false;me._wasdMoving=false;
        }
        /* WASD 移动且近期未动鼠标时，角色朝向跟随移动方向（按 A 朝左/D 朝右/W 朝上/S 朝下）；
           鼠标移动瞄准或开火时，立即切回鼠标瞄准方向 */
        const _recentMouse=(G._mouseAimT!=null&&(G.t-G._mouseAimT)<0.55);
        const _shooting=!!(me.act&&me.act.kind==='shoot');
        if(me._wasdMoving&&me._wasdAng!=null&&!_recentMouse&&!_shooting){
          const wAng=me._wasdAng;
          me._faceAng=wAng;
          me.aim=wAng;
          if(Math.abs(Math.cos(wAng))>=Math.abs(Math.sin(wAng)))me.dir=Math.cos(wAng)>=0?'right':'left';
          else me.dir=Math.sin(wAng)>=0?'down':'up';
        }else if(G.aimX!=null&&G.aimY!=null){
          const aAng=Math.atan2(G.aimY-me.y,G.aimX-me.x);
          me._faceAng=aAng;
          me.aim=aAng;
          if(Math.abs(Math.cos(aAng))>=Math.abs(Math.sin(aAng)))me.dir=Math.cos(aAng)>=0?'right':'left';
          else me.dir=Math.sin(aAng)>=0?'down':'up';
        }
      }
      if(global.SKTouch&&SKTouch.isTouchMode()&&!G.spectMode){
        if(me._faceAng==null) me._faceAng=dirAng(me.dir||'right');
        G.aimX=me.x+Math.cos(me._faceAng)*5;
        G.aimY=me.y+Math.sin(me._faceAng)*5;
      }
      if(G.spectMode){
        stepSpect(dt);
      }else if(DZ){
        /* 设计者走幽灵的飞行口径（6.5 米/秒 + 直线穿墙，见 clickAt / freeFly），
           不然 A* 会把他卡在掩体外面，验不到贴着家具的任务点。 */
        if(me.path) stepMove(me,dt,6.5);
        tickDoing(me,dt);
      }else if(me.alive&&!me.downed&&!me.detained){
        if(me.path) stepMove(me,dt,moveSpeed(me));
        tickDoing(me,dt);
      }else if(me.alive&&me.downed&&!me.detained){
        if((me.draggedBy!=null||(me.medkit|0)<=0)&&me._doing==='selfRevive'){
          const hadDrag=me.draggedBy!=null;
          me.doing=0;me._doing=null;me._dur=0;me._rv=null;
          toast(hadDrag?'被拖拽，自救中断':'医疗包被拿走，自救中断');
        }else if(me._doing==='selfRevive'){
          tickDoing(me,dt);
        }
      }else if(!me.alive&&me.ghost){
        if(me.path) stepMove(me,dt,6.5);
        tickDoing(me,dt);
      }
      /* 拖拽声：玩家与 AI 同时结算，低频摩擦和脚步/出刀明确分开（旁观者不发声） */
      if(!G.spectMode)for(const a of G.agents) dragSound(a,dt);
      for(const a of G.agents) if(a.drag!=null)syncDragOf(a);
      if(global.SKTouch){
        const items=(!G.spectMode&&me&&!G.meet&&!G.over)?collectInteractions(me):[];
        /* 尸体交互权限收口：仅推理模式与人鬼大战亮起拖拽/搜尸按钮，生化与全部扩展模式不亮 */
        const nearBody=canInteractCorpse(G)&&!G.spectMode&&me&&me.alive&&!me.downed&&G.agents.some(b=>b!==me&&(b.downed||(!b.alive&&!b.exiled))&&Math.hypot(b.x-me.x,b.y-me.y)<2.4);
        SKTouch.sync(G,{items,nearBody});
      }
      // AI：死者变幽灵（只给幽灵/DEV 看，活人看不到就不必模拟）
      if(G.tutorialMode&&G.me&&G.me._fenceToastT>0)G.me._fenceToastT=Math.max(0,G.me._fenceToastT-dt);
      if(G.tutorialMode)tutTick(dt);
      if(G.brawlMode)brawlTick(dt);
      if(G.extMode){
        const _mi=_extImpl();
        if(_mi){
          const _mc=_extCtx();
          if(_mi.tick)_mi.tick(_mc,dt);
          if(!G.over&&_mi.isOver){
            const _res=_mi.isOver(_mc);
            if(_res)endGame(!!_res.humanWin,_res.reason||'对局结束');
          }
        }
      }
      /* V4.4+ 凝墙/绊雷：存在即随主循环推进（成型延迟 / 激活 / 感应引爆 / 存在时长） */
      if(!DZ&&global.SKGadgets&&G._gadgetState)SKGadgets.tick(G,dt);
      if(!DZ)tickBullets(dt);
      if(me){
        const adsOn=!!(G._adsHeld&&canAds(me));
        me._ads=adsOn;
        const curB=G._adsBlend||0;
        G._adsBlend=adsOn?Math.min(1,curB+dt*8.5):Math.max(0,curB-dt*10.0);
        if(!adsOn&&!G._adsHeld&&G._adsBlend<=0.001)G._adsBlend=0;
      }
      if(!DZ&&global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){
        G._econTickSeq=(G._econTickSeq|0)+1;
        for(const ag of G.agents){
          const reloaded=SKWeaponEcon.tickReload(G,ag,dt);
          if(reloaded&&!G.spectMode&&ag===me){
            SND.ammo();
            if(SKWeaponEcon.isBioHero&&SKWeaponEcon.isBioHero(G,ag)){
              toast('超级步枪换弹完成（'+(ag._rifleMag|0)+'/∞）');
            }else{
              const _wn=(SKWeaponEcon.getWeaponName&&SKWeaponEcon.getWeaponName(SKWeaponEcon.getPrimaryId(G,ag)))||'步枪';
              toast(_wn+'换弹完成（'+(ag._rifleMag|0)+'/'+(ag._rifleReserve|0)+'）');
            }
          }
        }
        const _uiOpen=(global.SKBackpackOverlay&&SKBackpackOverlay.isOpen())||(global.SKSettings&&SKSettings.isOpen())||(global.SKMiniGame&&SKMiniGame.isOpen());
        if(G._fireHeld&&me&&me.alive&&!me.downed&&!me.detained&&!G.paused&&!G.meet&&!G.over&&!G.inspect&&!G.camView&&!G.pipePick&&!G.sabPick&&!G.wheel&&!_uiOpen&&!_ctrlPrepActive()&&!me._nadeCharge){
          if((me._weaponSlot||1)===1&&SKWeaponEcon.canFire(G,me)){
            shoot(true);
          }
        }
      }
      if(G.brawlMode&&G._wPress&&!G._wPress.held&&me&&me.alien&&me.alive&&!me.downed&&!me.detained){
        const holdMs=Math.max(150,(((SKSanity.BRAWL&&SKSanity.BRAWL.wHoldPipeSec)||0.45)*1000));
        if(performance.now()-G._wPress.t>=holdMs){
          G._wPress.held=true;
          if(!G.pipePick&&!G.paused&&!G.meet&&!G.over&&!G.inspect&&!G.camView&&!G.sabPick&&!G.wheel&&!(me.stunT>0))openPipePick();
        }
      }
      if(G.brawlMode&&me&&me._knifeCharge&&!me._knifeCharge.fired){
        if(!me.alive||me.downed||me.detained||!me.alien){me._knifeCharge=null;}
        else{
          const holdNeed=(SKSanity.BRAWL&&SKSanity.BRAWL.knifeThrowHoldSec)||1.5;
          const chargeDelay=0.2;
          me._knifeCharge.t+=dt;
          if(!me._knifeCharge.charging&&me._knifeCharge.t>=chargeDelay)me._knifeCharge.charging=true;
          if(me._knifeCharge.t>=holdNeed){
            me._knifeCharge.fired=true;
            throwKnife(me,shotAimAng(me));
            me._knifeCharge=null;
          }
        }
      }
      if(!DZ&&!G.tutorialMode)for(const a of G.agents){
        if(a===me&&!G.spectMode)continue;
        const _nonClassic=!!(G.extMode||G.brawlMode||G.bioMode);
        /* 母体 SKBotBase 统一帧前置（仅非经典模式）：冷却推进 + 积分购买（经典推理不经过，保持原 aiHuman/aiAlien 逻辑） */
        if(_nonClassic&&global.SKBotBase&&typeof SKBotBase.tickCommon==='function'){
          SKBotBase.tickCommon({G:G},a,dt);
        }
        /* 模式子体适配器钩子统一调度：注册了 adapter 的模式走 getModeAdapter(...).think，未注册回退旧 aiTick */
        if(G.brawlMode){
          const _ad=global.SKBotBase&&typeof SKBotBase.getModeAdapter==='function'?SKBotBase.getModeAdapter(G.bioMode?'bio':'brawl'):null;
          if(_ad&&typeof _ad.think==='function'&&(!_ad.ready||_ad.ready())){ _ad.think({G:G},a,dt); }
          else { brawlAiTick(a,dt); }
          continue;
        }
        if(G.extMode){
          const _mi=_extImpl();
          const _ad=global.SKBotBase&&typeof SKBotBase.getModeAdapter==='function'?SKBotBase.getModeAdapter(G.extMode):null;
          const _mc=_extCtx();
          if(_ad&&typeof _ad.think==='function'){
            if(_ad.think(_mc,a,dt))continue;
          }else if(_mi&&_mi.aiTick&&_mi.aiTick(_mc,a,dt))continue;
        }
        if(!a.alive){ aiGhost(a,dt); continue; }
        if(a.downed){ aiDowned(a,dt); continue; }
        if(a.detained)continue;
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
        if((a._idleBackoff||0)>0)a._idleBackoff=Math.max(0,a._idleBackoff-dt);
        if(!G.meet&&!G.over&&a.alive&&!a.downed&&!a.detained&&(a.stunT||0)<=0&&!(a.doing>0)&&!(a._doorWaitT>0)&&!(a._rest>0)&&
           Math.hypot(a.x-ox0,a.y-oy0)<1e-4&&!(a._reportPlan&&a._reportPlan.direct&&a._reportPlan.wait>0)){
          if(a.path&&a.path.length)stepMove(a,dt,moveSpeed(a));
          if((a._doorWaitT||0)<=0&&Math.hypot(a.x-ox0,a.y-oy0)<1e-4&&(a._idleBackoff||0)<=0){
            a.path=null;aiIdleRoam(a,dt);
            if(Math.hypot(a.x-ox0,a.y-oy0)<1e-4&&(!a.path||!a.path.length))a._idleBackoff=0.45;
          }
        }
        if(Math.hypot(a.x-ox0,a.y-oy0)<1e-4)a.moving=false;
        if(G.simDebug&&G.simMode)console.log('SIM ai done '+a.i);
      }
      if(global.SKTutorial&&global.SKTutorial.tick)global.SKTutorial.tick(G);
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
      // 出刀冷却（2026-12-14）：knife < 1 时启动 60s 冷却，结束恢复 1 把刀（上限 1）
      /* 2026-12-22 热点争夺（control）/ 爆破模式（demolition）/ 2026-12-28 护送模式（escort）无出刀：反叛军/伏击方不恢复刀，整段跳过 */
      if(!DZ&&G.extMode!=='control'&&G.extMode!=='demolition'&&G.extMode!=='escort'){
        const kCD=(SKSanity.KNIFE&&SKSanity.KNIFE.cooldown)||60;
        const kCap=(SKSanity.KNIFE&&SKSanity.KNIFE.regenCap)||1;
        for(const a of G.agents){
          if(!a.alive||!a.alien)continue;
          if((a.knife|0)>=1){a.knifeCD=0;continue;}
          if(!(a.knifeCD>0))a.knifeCD=kCD;
          a.knifeCD=Math.max(0,a.knifeCD-dt);
          if(a.knifeCD<=0){
            a.knife=Math.min(kCap,(a.knife|0)+1);
            a.knifeCD=0;
            if(!G.spectMode&&a===me)toast('利刃冷却完毕，已恢复 1 把刀');
          }
        }
      }
      // 濒死计时：到天亮才死
      if(!DZ&&G.t<=0) dawn();
      if(!DZ&&!G.tutorialMode)checkWin();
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
    /* ---------------- AI 夜间决策与行动（已拆至 js/ai/night-ai.js#SKNightAI） ---------------- */
    let _nightAI = null;
    function _ensureNightAI(){
      if(_nightAI)return _nightAI;
      _nightAI=SKNightAI.create({
        getG:()=>G,getSND:()=>SND,getShootK:()=>SHOOT_K,
        inPoly, inCorr, roomAt, free, nearestFree, pathClear, randIn, roomIdAt, doorBlockedSegment, losNow, outBlocksDoing, breakerOnTime, breakerOffTime, moveSpeed, walkTo, stepMove, nearPipe, roundTableClaimSpot, supplyPoints, nearSupply, supplyCoolLeft, supplyTargetFor, hear, sabRoomOk, sabSpot, damageRoom, startFix, logEvent, credAdd, topCred, obeyTrustMul, warmMate, credBroadcast, attention, observerVisionAt, agentAimAng, aiCanSee, aiHear, noticeTaskAbandon, noticeAction, witnessAlienAction, isMate, humanishOf, aiWantsLoot, observeBody, setAct, knifeLockLeft, knife, finishDoing, secbotWouldSee, botPos, openMeeting, targetDistMul, lastAlienEvo, startTask, inKnifeArc, fireShot, knifeBot, sabotageBot, secbotRaidOk, fireShotBot, toast, litZoneAt, topSus, bodyReported, markBodyReported, nightMeetLeft, ghostTaskAllowed, GHOST_TASK_CAP, botDead, evNow, mindReset, evPush, bestSusTarget, almostFoeOf, almostFriendOf, bestAlmostTarget, bestKnownTarget, affordableAlmostShot, audSusEstimate, publicHeat, publicInfluence, identityAxis, hostileProb, beliefOf, susAdd, bodyPos, bodyHasLoot, NIGHT, DOOR_SCAN_TIME, FIX_TIME, SUPPLY_AMMO_TIME, SUPPLY_MED_TIME, SUPPLY_QUAL_TIME, BREAKER_USE_R, EV_W, SGT, HUMAN_LIGHT_R, HUMAN_DARK_R, M, SKSanity, SKTrait, SKT2Space
      });
      return _nightAI;
    }
    function aiIdleRoam(a,dt){ return _ensureNightAI().aiIdleRoam(a,dt); }
    function aiGhost(a,dt){ return _ensureNightAI().aiGhost(a,dt); }
    function aiDowned(a,dt){ return _ensureNightAI().aiDowned(a,dt); }
    function draggerOf(victim){ return _ensureNightAI().draggerOf(victim); }
    function syncDragOf(a){ return _ensureNightAI().syncDragOf(a); }
    function startDrag(a,v,silent){ return _ensureNightAI().startDrag(a,v,silent); }
    function releaseDragBy(a,silent){ return _ensureNightAI().releaseDragBy(a,silent); }
    function releaseDrag(silent){ return _ensureNightAI().releaseDrag(silent); }
    function releaseAllDrags(silent){ return _ensureNightAI().releaseAllDrags(silent); }
    function dragSound(a,dt){ return _ensureNightAI().dragSound(a,dt); }
    function aiScanBodies(a,dt){ return _ensureNightAI().aiScanBodies(a,dt); }
    function aiReportApproach(a,dt){ return _ensureNightAI().aiReportApproach(a,dt); }
    function inMedRoom(x,y){ return _ensureNightAI().inMedRoom(x,y); }
    function medDropSpot(){ return _ensureNightAI().medDropSpot(); }
    function aiHuman(a,dt){ return _ensureNightAI().aiHuman(a,dt); }
    function hideSpotFor(rid){ return _ensureNightAI().hideSpotFor(rid); }
    function hideRoomFor(rid,x,y){ return _ensureNightAI().hideRoomFor(rid,x,y); }
    function sightRangeAt(x,y){ return _ensureNightAI().sightRangeAt(x,y); }
    function watchersAt(a,x,y,rad,except){ return _ensureNightAI().watchersAt(a,x,y,rad,except); }
    function alienAudienceInfo(a){ return _ensureNightAI().alienAudienceInfo(a); }
    function disguiseOptions(a,aud){ return _ensureNightAI().disguiseOptions(a,aud); }
    function disguiseRiskParts(a,aud,spot){ return _ensureNightAI().disguiseRiskParts(a,aud,spot); }
    function alienPlan(a,td){ return _ensureNightAI().alienPlan(a,td); }
    function ambushSpotFor(rid,sp){ return _ensureNightAI().ambushSpotFor(rid,sp); }
    function aiAlien(a,dt){ return _ensureNightAI().aiAlien(a,dt); }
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
        if(a.pipeRushT>0)a.pipeRushT=Math.max(0,a.pipeRushT-dt);
        if(a.stunT>0)a.stunT=Math.max(0,a.stunT-dt);
        if((a._escNadeSlowT||0)>0)a._escNadeSlowT=Math.max(0,a._escNadeSlowT-dt);
        /* 全模式统一复活保护：经典/推理模式无独立 tick，统一在此递减（ext/brawl/bio 各自递减，避免双减） */
        if((a._extInvulnT||0)>0 && !G.extMode && !G.brawlMode && !G.bioMode) a._extInvulnT=Math.max(0,a._extInvulnT-dt);
        /* 钻管道冷却：玩家与 AI 同一个计时（以前只有 AI 那条路递减，玩家根本不进这里） */
        if(a._pipeCD>0)a._pipeCD=Math.max(0,a._pipeCD-dt);
        /* 物理受击击退脉冲（玩家与 AI 完全同源，走 stepped collision 绝不穿墙） */
        if((a._knockT||0)>0){
          const kdt=Math.min(dt,a._knockT);
          a._knockT=Math.max(0,a._knockT-dt);
          if(a.alive){
            const steps=3;
            const sdx=(a._knockVx||0)*kdt/steps, sdy=(a._knockVy||0)*kdt/steps;
            for(let ks=0;ks<steps;ks++){
              const nx=a.x+sdx, ny=a.y+sdy;
              if(moveOk(nx,ny)&&moveOk((a.x+nx)*0.5,(a.y+ny)*0.5)&&!doorBlockedSegment(a.x,a.y,nx,ny)){
                a.x=nx; a.y=ny;
              }else if(Math.abs(sdx)>1e-5&&moveOk(nx,a.y)&&moveOk((a.x+nx)*0.5,a.y)&&!doorBlockedSegment(a.x,a.y,nx,a.y)){
                a.x=nx;
              }else if(Math.abs(sdy)>1e-5&&moveOk(a.x,ny)&&moveOk(a.x,(a.y+ny)*0.5)&&!doorBlockedSegment(a.x,a.y,a.x,ny)){
                a.y=ny;
              }else{
                a._knockT=0; break;
              }
            }
            if(a.downed){a.downX=a.x;a.downY=a.y;}
          }
        }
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
      if(G.brawlMode&&killer.alien)killer._brawlSwingCD=(G.bioMode?(SKSanity.BIO&&SKSanity.BIO.knifeSwingCD):(SKSanity.BRAWL&&SKSanity.BRAWL.knifeSwingCD))||1.5;
      if(killer.alien&&(killer.knife|0)<1&&!(killer.knifeCD>0)){
        const _escK=(G.extMode==='escort'&&SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort&&SKSanity.MODES_EXT.escort.ambushKnifeCD!=null)?SKSanity.MODES_EXT.escort.ambushKnifeCD:null;
        killer.knifeCD=_escK!=null?_escK:((SKSanity.KNIFE&&SKSanity.KNIFE.cooldown)||60);
      }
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
      hear(victim.x,victim.y,'knife',1.0,killer===G.me);
      let anyHit=false;
      const hitList=[];
      for(const v of victims){
        if((G.brawlMode||(G.extMode&&!G.ffaMode))&&v.alien===killer.alien)continue;
        const vang=Math.atan2(v.y-killer.y,v.x-killer.x);
        if(!G.spectMode&&v===G.me&&G.dev){
          G.fx.push({type:'shield',x:v.x,y:v.y,t:0.6,dur:0.6});
          if(killer&&killer!==G.me){killer.target=null;killer.path=null;}
          toast('DEV 无敌：这一刀没有生效');
          continue;
        }
        /* 全模式统一复活保护：_extInvulnT > 0 时免疫刀击/飞刀/一切近战 */
        if((v._extInvulnT||0)>0){
          G.fx.push({type:'shield',x:v.x,y:v.y,t:0.5,dur:0.5});
          if(!G.spectMode&&killer===G.me)toast((v._isVip?'博士':'目标')+' 处于无敌保护中！');
          continue;
        }
        if(G.brawlMode&&!v.alien){
          const SC=SKSanity.SCORE||{};
          if((v._brawlInvulnT||0)>0){
            G.fx.push({type:'shield',x:v.x,y:v.y,t:0.5,dur:0.5});
            if(!G.spectMode&&v===G.me)toast('无敌中，免疫本次刀击！');
            continue;
          }
          const brwHpMax=v._brawlHpMax||(SKSanity.BRAWL&&SKSanity.BRAWL.hpBase)||100;
          const brwKDmg=(SKSanity.BRAWL&&SKSanity.BRAWL.knifeDmg)||100;
          let brwKDmgEff=brwKDmg;
          if((v._armorHp|0)>0&&global.SKWeaponEcon&&typeof SKWeaponEcon.absorbArmor==='function'){
            const _armBK=SKWeaponEcon.absorbArmor(v,brwKDmgEff);
            if(_armBK&&_armBK.absorbed>0){
              brwKDmgEff=_armBK.remain;
              triggerHitFeedback(v,vang,{shield:true,text:'护甲 -'+_armBK.absorbed,knockDist:0.08,knockDur:0.08});
              if(!G.spectMode&&v===G.me)toast('护甲板吸收 -'+_armBK.absorbed+'（剩余护甲 '+(v._armorHp|0)+'）');
              if(brwKDmgEff<=0)continue;
            }
          }
          const brwRes=SKSanity.hpDamage(v._brawlHp==null?brwHpMax:v._brawlHp,brwKDmgEff,brwHpMax);
          v._brawlHp=brwRes.hp;
          if(!brwRes.dead){
            v._brawlInvulnT=1.0;
            addStat(killer,scoreDmgFor(killer,v,brwRes.dealt),'dmg',brwRes.dealt);
            if(!G.spectMode&&killer===G.me)pushCombatFeedback('hit','刀击命中 '+v.name+' -'+brwRes.dealt+'（剩 '+v._brawlHp+' 血）');
            G.fx.push({type:'blood',x:v.x,y:v.y,t:0.7,dur:0.7,ang:vang});
            triggerHitFeedback(v,vang,{dmg:brwRes.dealt,knockDist:0.42,knockDur:0.16,muteSnd:true});
            if(!G.spectMode&&v===G.me)toast('受到刀击 -'+brwRes.dealt+'！剩余血量 '+v._brawlHp+'/'+brwHpMax+'（1s 短暂无敌）');
            bioZombieHitHeal(killer);
            continue;
          }
          if(G.bioMode){
            anyHit=true;hitList.push(v);
            bioInfectVictim(killer,v,vang);
            bioZombieHitHeal(killer);
            continue;
          }
        }
        let _extKnifeDealt=0;
        if(G.extMode&&v._extHp!=null){
          const extCfg=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT[G.extMode])||{};
          const vipKDmg=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort&&SKSanity.MODES_EXT.escort.vipKnifeDmg!=null)?SKSanity.MODES_EXT.escort.vipKnifeDmg:50;
          if(v.alien!==killer.alien) notifyExtHit(v,killer,'knife',vang);
          const kDmg=v._isVip?vipKDmg:(extCfg.knifeDmg!=null?extCfg.knifeDmg:50);
          let kDmgEff=kDmg;
          /* 护送模式刀伤护盾优先级：治疗护盾先于跨档护盾 */
          if(v._isVip&&G.extMode==='escort'&&kDmgEff>0){
            const _escKM=_extImpl();
            if(_escKM&&typeof _escKM.absorbMedShield==='function'){
              const _kmR=_escKM.absorbMedShield(G,kDmgEff,{source:'knife',attacker:killer,x:v.x,y:v.y});
              if(_kmR&&_kmR.absorbed>0){
                noteDmgAbsorbed(killer,v,_kmR.absorbed);
                kDmgEff=Math.max(0,kDmgEff-_kmR.absorbed);
                if(!G.spectMode&&killer===G.me){
                  pushCombatFeedback('hit','护盾吸收 -'+_kmR.absorbed+'（博士护盾 '+Math.max(0,_kmR.hp|0)+'）',SKPal.n150);
                  toast('博士治疗护盾吸收 -'+_kmR.absorbed+'（剩余 '+Math.max(0,_kmR.hp|0)+'）');
                }
                if(kDmgEff<=0)continue;
              }
            }
          }
          if(v._isVip&&G.extMode==='escort'&&kDmgEff>0&&(v._vipTierShieldHp||0)>0){
            const _escKS=_extImpl();
            if(_escKS&&typeof _escKS.absorbVipTierShield==='function'){
              const _ksR=_escKS.absorbVipTierShield(G,v,kDmgEff,{source:'knife',attacker:killer,x:v.x,y:v.y});
              if(_ksR&&_ksR.absorbed>0){
                noteDmgAbsorbed(killer,v,_ksR.absorbed);
                kDmgEff=Math.max(0,_ksR.remain||0);
                if(!G.spectMode&&killer===G.me){
                  pushCombatFeedback('hit','跨档护盾吸收 -'+_ksR.absorbed+'（博士护盾 '+Math.ceil(_ksR.hp)+'）',SKPal.n150);
                  toast('博士跨档护盾吸收 -'+_ksR.absorbed+'（剩余 '+Math.ceil(_ksR.hp)+'）');
                }
                if(kDmgEff<=0)continue;
              }
            }
          }
          if(kDmgEff>0&&(v._armorHp|0)>0&&!v._isVip&&global.SKWeaponEcon&&typeof SKWeaponEcon.absorbArmor==='function'){
            const _armK=SKWeaponEcon.absorbArmor(v,kDmgEff);
            if(_armK&&_armK.absorbed>0){
              kDmgEff=_armK.remain;
              triggerHitFeedback(v,vang,{shield:true,text:'护甲 -'+_armK.absorbed,knockDist:0.08,knockDur:0.08});
              if(!G.spectMode&&v===G.me)toast('护甲板吸收 -'+_armK.absorbed+'（剩余护甲 '+(v._armorHp|0)+'）');
              if(kDmgEff<=0)continue;
            }
          }
          const hpMaxK=v._extHpMax||100;
          const kRes=SKSanity.hpDamage(v._extHp,kDmgEff,hpMaxK);
          v._extHp=kRes.hp;
          _extKnifeDealt=kRes.dealt;
          /* V4.3.3 分阶段血量：刀伤后同步档位（直接致死不触发跨档收益） */
          if(v._isVip&&G.extMode==='escort'){
            const _escKT=_extImpl();
            if(_escKT&&typeof _escKT.syncVipTier==='function')_escKT.syncVipTier(G,v,{fromDamage:true});
          }
          {
            const _telK=G.modeState&&G.modeState.tel;
            if(_telK&&_telK.knife){
              const _kk=killer.alien?'alien':'human';
              const _vk=v._isVip?'vip':(v.alien?'alien':'human');
              _telK.knife.hits[_kk]++; _telK.knife.dmg[_kk]+=kRes.dealt;
              _telK.knife.hitsOn[_vk]++; _telK.knife.dmgOn[_vk]+=kRes.dealt;
              if(kRes.dead){ _telK.knife.kills[_kk]++; _telK.knife.killsOn[_vk]++; }
            }
          }
          if(G.extMode)noteDmgDealt(killer,v,kRes.dealt);
          const _ptsK=scoreDmgFor(killer,v,kRes.dealt);
          addStat(killer,_ptsK,'dmg',kRes.dealt);
          G.fx.push({type:'slash',x:v.x,y:v.y,t:0.5,dur:0.5,ang:vang,by:killer.i});
          G.fx.push({type:'blood',x:v.x,y:v.y,t:0.85,dur:0.85,ang:vang});
          setAct(v,'hurt',0.45,{ang:vang});
          if(!kRes.dead){
            anyHit=true;
            triggerHitFeedback(v,vang,{dmg:kRes.dealt,knockDist:0.42,knockDur:0.16,muteSnd:true});
            if(!G.spectMode&&killer===G.me){
              pushCombatFeedback('hit',(v._isVip?'重创博士 -':'斩伤 '+v.name+' -')+kRes.dealt+fmtHitPts(_ptsK),v._isVip?SKPal.sand:SKPal.sandBright);
              toast(v._isVip
                ? ('重创博士 -'+kRes.dealt+' 血（剩余 '+v._extHp+'/'+hpMaxK+'）')
                : ('斩伤 '+v.name+' -'+kRes.dealt+' 血（剩余 '+v._extHp+'/'+hpMaxK+'）'));
            }else if(!G.spectMode&&v===G.me){
              toast('受到刀击 -'+kRes.dealt+'！剩余血量 '+v._extHp+'/'+hpMaxK);
            }
            continue;
          }
        }
        anyHit=true;
        hitList.push(v);
        {
          const _kDmgAmt=_extKnifeDealt>0?0:(G.brawlMode?((SKSanity.BRAWL&&SKSanity.BRAWL.knifeDmg)||100):1);
          const _dPts=_kDmgAmt>0?scoreDmgFor(killer,v,_kDmgAmt):0;
          const _kPts=scoreKillFor(killer,v);
          addStat(killer,_dPts+_kPts,_kDmgAmt>0?'dmg':null,_kDmgAmt);
          addStat(killer,0,'k',1);
          addStat(v,0,'d',1);
          grantAssists(v,killer);
          pushKillFeed(killer,v,'knife',_dPts+_kPts);
          if(!G.spectMode&&killer===G.me)pushCombatFeedback('kill','击倒 '+v.name+fmtPts(_dPts+_kPts));
        }
        /* 濒死致盲（2026-12-15）：被击倒者无法分辨攻击者身份（不写 saw_knife_self / trustCert / markMate） */
        setAct(v,'hurt',0.6,{ang:vang});
        G.fx.push({type:'slash',x:v.x,y:v.y,t:0.5,dur:0.5,ang:vang,by:killer.i});
        G.fx.push({type:'blood',x:v.x,y:v.y,t:0.9,dur:0.9,ang:vang});
        v.downed=true; v.downAt=G.t;
        v.downSeq=(v.downSeq||0)+1;   /* 倒下事件编号：报告一次性按它绑定 */
        v.downX=v.x; v.downY=v.y; v.killedBy=killer.i;
        triggerHitFeedback(v,vang,{lethal:true,dmg:_extKnifeDealt>0?_extKnifeDealt:null,text:_extKnifeDealt>0?null:(G.brawlMode?'-100 击倒!':'致命一击!')});
        /* 异形记下自己刚放倒谁：稍后可能绕一圈再回来"发现"尸体，用会议拖时间 */
        if(killer.alien){killer._killBody=v.i;killer._killAt=evNow();killer._killDecided=false;}
        v.woundCause='knife'; v.downRoom=roomIdAt(v.x,v.y);
        v.searched=false;
        logEvent('knife',{actor:killer.i,victim:v.i,room:v.downRoom,
          x:+v.x.toFixed(1),y:+v.y.toFixed(1)});
        v.path=null; v.doing=0; v._doing=null; v._fix=null; v._rv=null; v._sv=null; v._taskPt=null;
        witnessAlienAction(killer,v.x,v.y,6,'knife',v);
        aiHear('knife',v.x,v.y,SKSanity.SOUND.knifeR,{actor:killer,victim:v});
        screamFor(v);
        if(!G.spectMode&&v===G.me){
          if(global.SKMiniGame&&SKMiniGame.isOpen())SKMiniGame.close();
          v._mg=false;
          closeWheel(true);closeCams(true);closePipePick(true);closeSabPick(true);G.sabTarget=null;toast('你被出刀击倒，濒死');
        }
        if(G.extMode){
          const _mi=_extImpl();
          if(_mi&&_mi.onKill)_mi.onKill(_extCtx(),killer,v,'knife');
        }
      }
      /* 放倒即触发逃逸加速（只给异形；拖尸中不生效，见 moveSpeed 的次序） */
      if(anyHit)killRushStart(killer);
      return victims;
    }

    /* 被击倒者喊叫：公开 CC0 人声采样。
       可听半径 = SKSanity.SOUND.screamR（15 米，玩家与 AI 同一判据）。
       以前玩家侧只挡到 16 米、且 volAt 有 0.14 底音，等于"隔半张图也听得见"；
       现在超出 15 米直接不播，AI 听觉也读同一个数。 */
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
      a.path=null; a.doing=0; a._doing=null; a._fix=null; a._rv=null; a._sv=null; a._taskPt=null;
      a.redT=0; a.stunT=0;
      if(a.drag!=null)releaseDragBy(a,true);
      const dg=draggerOf(a);
      if(dg)releaseDragBy(dg,true);
      if(!G.spectMode&&a===G.me){
        G.drag=null;
        document.getElementById('dragtag').classList.add('hide');
        if(global.SKMiniGame&&SKMiniGame.isOpen())SKMiniGame.close();
        a._mg=false;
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
        const bp=b?bodyPos(b):null;
        const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
        if(!b||!bp||Math.hypot(bp[0]-a.x,bp[1]-a.y)>sr){
          a._doing=null; a._sv=null;
          if(actor)toast('距离过远，搜查中断');
          return;
        }
        a._doing=null; a._sv=null;
        G.fx.push({type:'search',x:a.x,y:a.y,t:0.5,dur:0.5});
        if(b){
          const first=!b.searched;
          b.searched=true;
          /* 玩家查看只取证；AI 仍按原逻辑自动取走自己缺的物资 */
          const got=actor?{bullet:0,medkit:0,qual:0,none:true}:lootBody(a,b);
          if(got.medkit&&b._doing==='selfRevive'&&(b.medkit|0)<=0){
            b.doing=0;b._dur=0;b._doing=null;b._rv=null;
          }
          const bp=bodyPos(b);
          logEvent('search',{actor:a.i,victim:b.i,first:first,none:!!got.none,
            room:bp?roomIdAt(bp[0],bp[1]):null,
            x:bp?+bp[0].toFixed(1):null,y:bp?+bp[1].toFixed(1):null,
            bullet:got.bullet,medkit:got.medkit,qual:got.qual});
          if(first){
            addStat(a,(SKSanity.SCORE&&SKSanity.SCORE.search)||3,'search',1);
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
      if(a._doing==='selfRevive'){
        if(a.downed&&a.alive&&!a.detained&&a.draggedBy==null&&a.medkit>0){
          const stun=(SKSanity.STAND&&SKSanity.STAND.reviveStun!=null)?SKSanity.STAND.reviveStun:6;
          a.downed=false;a.downAt=0;a.killedBy=null;a.medkit=0;
          a._extInvulnT=Math.max(a._extInvulnT||0,(SKSanity.RESPAWN_PROTECT_SEC!=null?SKSanity.RESPAWN_PROTECT_SEC:1.0));
          if(G.brawlMode)a._brawlInvulnT=Math.max(a._brawlInvulnT||0,(SKSanity.RESPAWN_PROTECT_SEC!=null?SKSanity.RESPAWN_PROTECT_SEC:1.0));
          a.stunT=stun;a.path=null;a.moving=false;
          a.woundCause=null;a.downRoom=null;a.downX=null;a.downY=null;a.searched=false;
          G.fx.push({type:'heal',x:a.x,y:a.y,t:1.2,dur:1.2});
          setAct(a,'heal',0.7,{ang:0});
          logEvent('revive',{actor:a.i,victim:a.i,method:'medkit_self',stun:stun,room:roomIdAt(a.x,a.y),
            x:+a.x.toFixed(1),y:+a.y.toFixed(1)});
          if(actor){toast(stun>0?('自救成功 · '+stun+'s 内无法移动'):'自救成功');SND.revive();}
          if(G.stats)G.stats.medkitRevives=(G.stats.medkitRevives||0)+1;
          if(G.simMode&&G.simStats){G.simStats.revives++;G.simStats.medkitRevives++;}
        }
        a._rv=null;a._doing=null;return;
      }
      if(a._doing==='revive'){
        const v=a._rv;
        /* 被拖拽期间救不活（2026-11-20 用户裁定）：这里不再撒手拖拽再强行救起，
           拖拽中直接作废本次读条 —— 与 startDrag 的中断循环同一条，两侧一致。 */
        if(v&&v.downed&&v.alive&&v.draggedBy==null){
          const stun=(G.brawlMode)?0:((SKSanity.STAND&&SKSanity.STAND.reviveStun!=null)?SKSanity.STAND.reviveStun:6);
          v.downed=false;v.downAt=0;v.killedBy=null;a.medkit=Math.max(0,(a.medkit|0)-1);
          v._extInvulnT=Math.max(v._extInvulnT||0,(SKSanity.RESPAWN_PROTECT_SEC!=null?SKSanity.RESPAWN_PROTECT_SEC:1.0));
          if(G.brawlMode&&!v.alien){const _oldBhp=v._brawlHp==null?(v._brawlHpMax||100):v._brawlHp;v._brawlHp=v._brawlHpMax||((SKSanity.BRAWL&&SKSanity.BRAWL.hpBase)||100);v._brawlInvulnT=Math.max(v._brawlInvulnT||0,(SKSanity.RESPAWN_PROTECT_SEC!=null?SKSanity.RESPAWN_PROTECT_SEC:1.0));const _revGain=Math.max(0,Math.round(v._brawlHp-_oldBhp));if(_revGain>0&&!SIM_RUN)pushDmgPopup(v,'+'+_revGain,{color:SKPal.greenBright,dur:0.85});}
          v.stunT=stun;v.path=null;v.moving=false;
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
          logEvent('revive',{actor:a.i,victim:v.i,method:'medkit',stun:stun,room:roomIdAt(v.x,v.y),
            x:+v.x.toFixed(1),y:+v.y.toFixed(1)});
          if(actor){toast(stun>0?('救起 '+v.name+' · '+stun+'s 内无法移动'):('救起 '+v.name));SND.revive();}
          addStat(a,(SKSanity.SCORE&&SKSanity.SCORE.revive)||8,'revive',1);
          addStat(a,0,'a',1);
          if(G.stats)G.stats.medkitRevives=(G.stats.medkitRevives||0)+1;
          if(G.simMode&&G.simStats){G.simStats.revives++;G.simStats.medkitRevives++;}
        }
        a._rv=null;a._doing=null;return;
      }
      /* 任务结算：按实际修的点记账；乱序完成时把该点交换到 tIdx 槽位，
         保持 [0,tIdx) 全是已完成任务，tIdx 仍是“已完成数量”。
         守卫：只有 _doing === 'task' 才允许走任务结算，防止故障被队友修好/超时或其它状态残留时误记正式任务。 */
      if(a._doing!=='task'){a._doing=null;a.doing=0;a._taskPt=null;return;}
      a._doing=null;a.doing=0;
      /* 教程模式：内鬼假装做任务不加维修分，直接标记完成演戏 */
      if(G.tutorialMode&&a.alien){
        a._taskPt=null;
        G.tutFakeDone=true;
        if(actor){SND.done();toast('假装做任务完成 · 成功混过视野');}
        return;
      }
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
      if(isRoomTag(p.room,'power')&&p.label==='电路维修'&&!G.powerFixed){
        G.powerFixed=true; powerFix=true;
        if(G.lightState!==2){G.lightState=1;refreshLight();}
        const br=M.facility.find(f=>f.kind==='breaker');
        if(br)G.fx.push({type:'power',x:br.x,y:br.y,t:1.2,dur:1.2,on:true});
        hear(p.x,p.y,'power',0.9,actor===G.me);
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
      if(G.tutorialMode||G.brawlMode||G.extMode)return;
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
      const br=roomByTag('bridge');
      if(br){
        const alive=G.agents.filter(a=>a.alive);
        placeInBridge(br,alive,G.me);
        for(const a of alive){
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
    
    /* ---- 两台机器人（已拆至 js/engine/bots.js#SKBots） ---- */
    let _bots = null;
    function _ensureBots(){
      if(_bots)return _bots;
      _bots=SKBots.create({
        getG:()=>G,getSND:()=>SND,M,free,nearestFree,astar,losWalls,
        inMedRoom,roomIdAt,draggerOf,releaseDragBy,setAct,hear,aiHear,
        witnessDetain,logEvent,toast,SKSanity,emoAdd,credAdd
      });
      return _bots;
    }
    function secArcOk(sec,x,y){ return _ensureBots().secArcOk(sec,x,y); }
    function secbotWouldSee(x,y){ return _ensureBots().secbotWouldSee(x,y); }
    function secPreemptArrest(attacker){ return _ensureBots().secPreemptArrest(attacker); }
    function resetBots(){ return _ensureBots().resetBots(); }
    function botPos(kind){ return _ensureBots().botPos(kind); }
    function secJail(){ return _ensureBots().secJail(); }
    function medbotHome(){ return _ensureBots().medbotHome(); }
    function botTick(dt){ return _ensureBots().botTick(dt); }

    function checkWin(){
      if(G.over||G.designMode||G.tutorialMode||G.brawlMode||G.extMode)return true;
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
    function finalizeScores(win){
      if(!G||G._scoresFinalized)return;
      G._scoresFinalized=true;
      const SC=SKSanity.SCORE||{};
      /* 从事件流补齐经典模式的任务、破坏、放逐投票分 */
      if(Array.isArray(G.events)){
        const exiledBySeq={};
        for(const ev of G.events){
          if(ev.kind==='exile'&&ev.target>=0)exiledBySeq[ev.seq||ev.night]=ev.target;
        }
        for(const ev of G.events){
          const ag=ev.actor!=null?G.agents[ev.actor]:null;
          if(!ag)continue;
          if(ev.kind==='task'){
            addStat(ag,ev.ghost?(SC.ghostTask||3):(ev.hard?(SC.hardTask||6):(SC.task||4)),'task',1);
          }else if(ev.kind==='sabotage'||ev.kind==='sab'){
            addStat(ag,SC.sab||5,'sab',1);
          }else if(ev.kind==='vote'&&ev.target>=0){
            const s=ev.seq||ev.night;
            if(exiledBySeq[s]===ev.target){
              const t=G.agents[ev.target];
              if(t&&t.alien)addStat(ag,SC.voteOk||10,'voteOk',1);
              else if(t&&!t.alien&&!ag.alien)addStat(ag,SC.voteBad!=null?SC.voteBad:-4,'voteBad',1);
            }
          }
        }
      }
      for(const a of G.agents){
        if(a&&(a._ctrlBench||a._bench))continue; /* 替补席不计胜负分、不进战绩表 */
        ensureStat(a);
        const onWinSide=win?!a.alien:!!a.alien;
        if(onWinSide)addStat(a,SC.win||15,null,0);
      }
    }
    function _escHtml(s){
      return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }
    function _fmtDuration(sec){
      const s=Math.max(0,Math.round(sec||0));
      const m=Math.floor(s/60), r=s%60;
      return String(m).padStart(2,'0')+':'+String(r).padStart(2,'0');
    }
    function _endModeLabel(){
      const st=G.modeState||{};
      if(G.extMode==='control'){
        const n=Math.max(1,Math.floor(G.agents.filter(a=>a&&!(a._ctrlBench||a._bench)).length/2));
        return '热点争夺 '+n+'v'+n;
      }
      if(G.extMode==='demolition'){
        const n=Math.max(1,Math.floor(G.agents.filter(a=>a&&!(a._ctrlBench||a._bench)).length/2));
        return '爆破模式 '+n+'v'+n;
      }
      const map={escort:'护送 VIP',extract:'武装撤离',escape:'黑夜逃生',br:'失压大乱斗',boss:'头目模式',expedition:'深空探险'};
      if(G.extMode)return map[G.extMode]||G.extMode;
      if(G.bioMode)return '生化模式';
      if(G.brawlMode)return '人类守卫核心';
      if(G.mode==='trio')return '盲鬼推理';
      return '经典推理';
    }
    function _endMapLabel(){
      const cm=(global.SKMaps&&typeof global.SKMaps.current==='function')?global.SKMaps.current():null;
      return (cm&&(cm.name||cm.title))||(M&&M.name)||'返航号';
    }
    function _endDurationSec(){
      const st=G.modeState||{};
      if(G.extMode==='control'){
        const c0=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT.control)||{};
        return Math.max(0,(c0.durSec||480)-(st.timeLeft||0));
      }
      if(G.extMode==='br'||G.extMode==='boss')return st.elapsed||G.playT||0;
      if(G.bioMode||G.brawlMode)return G.brawlEndless?(G.brawlT||0):Math.max(0,(G.brawlDur||90)-(G.brawlT||0));
      return G.playT||0;
    }
    function _endOutcomeKind(win){
      const st=G.modeState||{};
      if(G.extMode==='control'&&Math.floor(st.humScore||0)===Math.floor(st.aliScore||0))return 'draw';
      if(G.extMode==='demolition'&&(st.blueScore|0)===(st.redScore|0))return 'draw';
      if(G.spectMode||!G.me)return win?'win':'lose';
      if(G.extMode==='boss'||G.extMode==='extract'||G.extMode==='br'||G.extMode==='expedition')return win?'win':'lose';
      const meWon=G.me.alien?!win:!!win;
      return meWon?'win':'lose';
    }
    function _renderEndHeader(win, why){
      const card=document.querySelector('#end .card');
      if(card)card.setAttribute('data-outcome',_endOutcomeKind(!!win));
      const metaEl=document.getElementById('e-meta');
      if(metaEl)metaEl.textContent=_endModeLabel()+' · '+_endMapLabel()+' · '+_fmtDuration(_endDurationSec());
      const heroEl=document.getElementById('e-score-hero');
      if(!heroEl)return;
      const st=G.modeState||{};
      if(G.extMode==='control'){
        heroEl.innerHTML='<span class="end-sc-team end-sc-blue">建制军 <b>'+Math.floor(st.humScore||0)+'</b></span>'+
          '<span class="end-sc-sep">:</span>'+
          '<span class="end-sc-team end-sc-red"><b>'+Math.floor(st.aliScore||0)+'</b> 反叛军</span>';
      }else if(G.extMode==='demolition'){
        heroEl.innerHTML='<span class="end-sc-team end-sc-blue">建制军 <b>'+(st.blueScore|0)+'</b></span>'+
          '<span class="end-sc-sep">:</span>'+
          '<span class="end-sc-team end-sc-red"><b>'+(st.redScore|0)+'</b> 反叛军</span>';
      }else if(G.extMode==='escort'){
        let vip=null;
        for(let i=0;i<G.agents.length;i++)if(G.agents[i]&&G.agents[i]._isVip){vip=G.agents[i];break;}
        const hp=vip?Math.max(0,vip._extHp|0):0;
        const hpMax=vip?Math.max(1,vip._extHpMax||3000):3000;
        heroEl.innerHTML='<span class="end-sc-kpi end-sc-gold">巡检 '+Math.round((st.vipProg||0)*100)+'%</span>'+
          '<span class="end-sc-sep">·</span><span class="end-sc-kpi">博士 '+hp+'/'+hpMax+'</span>';
      }else if(G.bioMode){
        const humAlive=G.agents.filter(a=>a&&!a.alien&&a.alive&&!a.downed).length;
        const zomN=G.agents.filter(a=>a&&a.alien).length;
        heroEl.innerHTML='<span class="end-sc-team end-sc-blue">人类 <b>'+humAlive+'</b></span>'+
          '<span class="end-sc-sep">:</span>'+
          '<span class="end-sc-team end-sc-red"><b>'+zomN+'</b> 僵尸</span>';
      }else if(G.brawlMode){
        heroEl.innerHTML='<span class="end-sc-kpi end-sc-gold">总击倒 '+(G.brawlKills|0)+'</span>';
      }else if(G.extMode==='extract'){
        heroEl.innerHTML='<span class="end-sc-kpi end-sc-gold">撤离 '+(st.extractedCount|0)+' 人</span>';
      }else if(G.extMode==='escape'){
        heroEl.innerHTML='<span class="end-sc-kpi end-sc-gold">逃生 '+(st.escapedCount|0)+' 人 · 电闸 '+(st.breakersDone|0)+'/'+(st.breakerNeed||2)+'</span>';
      }else if(G.extMode==='boss'){
        const mobs=st.mobs||[];
        let deadM=0;
        for(let i=0;i<mobs.length;i++)if(mobs[i]&&!mobs[i].alive)deadM++;
        heroEl.innerHTML='<span class="end-sc-kpi end-sc-gold">清除 '+deadM+'/'+mobs.length+'</span>';
      }else if(G.extMode==='br'){
        const alv=G.agents.filter(a=>a&&a.alive&&!a.downed).length;
        heroEl.innerHTML='<span class="end-sc-kpi end-sc-gold">存活 '+alv+'/'+G.agents.length+'</span>';
      }else{
        const humAlive=G.agents.filter(a=>a&&!a.alien&&a.alive&&!a.downed).length;
        const aliAlive=G.agents.filter(a=>a&&a.alien&&a.alive&&!a.downed).length;
        heroEl.innerHTML='<span class="end-sc-team end-sc-blue">人类存活 <b>'+humAlive+'</b></span>'+
          '<span class="end-sc-sep">·</span>'+
          '<span class="end-sc-team end-sc-red">内鬼存活 <b>'+aliAlive+'</b></span>';
      }
    }
    function renderScoreboard(){
      const host=document.getElementById('e-score');
      if(!host)return;
      host.innerHTML='';
      const list=G.agents.filter(a=>a&&!(a._ctrlBench||a._bench)).map(a=>({a,st:ensureStat(a)})).sort((x,y)=>(y.st.score-x.st.score)||(y.st.k-x.st.k)||(y.st.dmg-x.st.dmg));
      const maxDmg=Math.max(0,...list.map(x=>x.st.dmg||0));
      const maxInf=Math.max(0,...list.map(x=>x.st.infect||0));
      const maxRev=Math.max(0,...list.map(x=>x.st.revive||0));
      const maxCr=Math.max(0,...list.map(x=>x.st.crate||0));
      const maxSite=Math.max(0,...list.map(x=>(x.a&&x.a._siteScore)|0));
      const minD=Math.min(...list.map(x=>x.st.d||0));
      const halfN=Math.ceil(list.length/2);
      const dmgTitleMin=(G.extMode||G.brawlMode)?100:3;
      const _miScore=G.extMode?_extImpl():null;
      const mvpAgent=(list.length&&list[0].st.score>0)?list[0].a:null;

      const metaOf=(it,idx)=>{
        const a=it.a, st=it.st;
        let camp=G.bioMode
          ?(a._bioMother?'母体':(a._bioWasHero?'人类英雄':(a.alien?'僵尸':'人类')))
          :((G.extMode==='control'||G.extMode==='demolition')?(a.alien?'反叛军':'建制军')
            :(G.extMode==='escort'?(a._isVip?'博士':(a.alien?'伏击':'护卫'))
              :(G.extMode==='boss'?'小队'
                :(a.alien?'内鬼':'人类'))));
        /* 结算页阵营列鲜亮色（V4.9 压灰完全回调：还原压灰前蓝/红/金/琥珀口径） */
        let campCol=G.bioMode
          ?(a._bioMother?SKPal.endBioMother:(a._bioWasHero?SKPal.endVip:(a.alien?SKPal.endHunt:SKPal.endSurvivor)))
          :((G.extMode==='control'||G.extMode==='demolition')?(a.alien?SKPal.endRedTeam:SKPal.endBlueTeam)
            :(G.extMode==='escort'?(a._isVip?SKPal.endVip:(a.alien?SKPal.endHunt:SKPal.endBlueTeam))
              :(a.alien?SKPal.endHunt:SKPal.endSurvivor)));
        const extras=[];
        if(_miScore&&_miScore.scoreMeta){
          const _sm=_miScore.scoreMeta(_extCtx(),a);
          if(_sm){
            if(_sm.camp)camp=_sm.camp;
            if(_sm.campCol)campCol=_sm.campCol;
            if(_sm.extra)extras.push(_sm.extra);
          }
        }
        if(st.infect)extras.push('感染'+st.infect);
        if(st.revive)extras.push('救'+st.revive);
        if(st.crate)extras.push('箱'+st.crate);
        if(st.task)extras.push('任'+st.task);
        if(st.search)extras.push('搜'+st.search);
        if(st.voteOk)extras.push('中'+st.voteOk);
        let title='';
        if(_miScore&&_miScore.badgeFor){
          const mb=_miScore.badgeFor(_extCtx(),a,st,{idx,maxDmg,maxInf,maxRev,maxCr,maxSite,minD,halfN});
          if(mb&&mb!=='MVP')title=mb;
        }
        if(!title){
          if(maxDmg>=dmgTitleMin&&st.dmg===maxDmg)title='输出王';
          else if(maxInf>=2&&st.infect===maxInf)title='感染王';
          else if(maxRev>=2&&st.revive===maxRev)title='救世主';
          else if(maxCr>=3&&st.crate===maxCr)title='物资官';
          else if(idx<halfN&&st.d===minD&&st.score>0)title='不死鸟';
        }
        return {camp,campCol,extras,title};
      };

      const isDualTeam=(G.extMode==='control'||G.extMode==='demolition'||G.extMode==='escort'||G.extMode==='escape'||G.bioMode||G.brawlMode);
      if(isDualTeam){
        const teamA=list.filter(it=>!it.a.alien);
        const teamB=list.filter(it=>!!it.a.alien);
        const labelA=(G.extMode==='control'||G.extMode==='demolition')?'建制军'
          :(G.extMode==='escort'?'护卫方':(G.extMode==='escape'?'幸存者':'人类方'));
        const labelB=(G.extMode==='control'||G.extMode==='demolition')?'反叛军'
          :(G.extMode==='escort'?'伏击方':(G.extMode==='escape'?'猎手':(G.bioMode?'僵尸方':'内鬼方')));
        const grid=document.createElement('div');
        grid.className='end-dual-grid';
        const buildTeamPanel=(teamList,label,cls)=>{
          const box=document.createElement('div');
          box.className='end-team-box '+cls;
          const sumK=teamList.reduce((s,it)=>s+(it.st.k|0),0);
          const sumScore=teamList.reduce((s,it)=>s+(it.st.score|0),0);
          box.innerHTML='<div class="end-team-hdr"><span>'+label+'（'+teamList.length+'人）</span>'+
            '<span class="end-team-stat">总击杀 '+sumK+' · 总分 '+sumScore+'</span></div>';
          const tbl=document.createElement('table');
          tbl.className='end-tbl';
          const isEscortTbl=(G.extMode==='escort');
          /* 左右两栏严格保持相同从左到右列序：序号 → 成员 → 击杀 → 死/助 → 伤害 →（护送：对博士 → 对护卫）→ 得分（严禁镜像） */
          if(isEscortTbl){
            tbl.innerHTML='<colgroup><col style="width:5%"><col style="width:21%"><col style="width:8%"><col style="width:10%"><col style="width:11%"><col style="width:15%"><col style="width:15%"><col style="width:15%"></colgroup>'+
              '<thead><tr><th class="col-rank">#</th><th>成员</th><th class="col-r">击杀</th>'+
              '<th class="col-c">死/助</th><th class="col-r">伤害</th><th class="col-r">对博士</th><th class="col-r">对护卫</th><th class="col-r">得分</th></tr></thead>';
          }else{
            tbl.innerHTML='<thead><tr><th class="col-rank">#</th><th>成员</th><th class="col-r">击杀</th>'+
              '<th class="col-c">死/助</th><th class="col-r">伤害</th><th class="col-r">得分</th></tr></thead>';
          }
          const tb=document.createElement('tbody');
          teamList.forEach((it,tIdx)=>{
            const a=it.a, st=it.st;
            const gIdx=list.indexOf(it);
            const m=metaOf(it,gIdx);
            const isMe=(!G.spectMode&&a===G.me);
            const isMvp=(a===mvpAgent);
            const tr=document.createElement('tr');
            if(isMe)tr.className='end-row-me';
            else if(isMvp)tr.className='end-row-mvp';
            const roleTag=(G.extMode==='escort'&&a._isVip)?' <span class="end-badge end-badge-title">博士</span>'
              :(G.bioMode&&a._bioMother?' <span class="end-badge end-badge-title">母体</span>'
                :(G.bioMode&&a._bioWasHero?' <span class="end-badge end-badge-title">英雄</span>':''));
            const bHtml=(isMe?'<span class="end-badge end-badge-me">你</span>':'')+
              (isMvp?'<span class="end-badge end-badge-mvp">MVP</span>':'')+
              roleTag+
              (m.title?'<span class="end-badge end-badge-title">'+_escHtml(m.title)+'</span>':'');
            tr.innerHTML='<td class="col-rank">'+(tIdx+1)+'</td>'+
              '<td class="col-name">'+_escHtml(tagName(a))+bHtml+'</td>'+
              '<td class="col-r">'+(st.k|0)+'</td>'+
              '<td class="col-c">'+(st.d|0)+'/'+(st.a|0)+'</td>'+
              '<td class="col-r">'+(st.dmg|0)+'</td>'+
              (isEscortTbl?('<td class="col-r">'+fmtEscDmg(st.dmgVip|0,st.dmgVipShield|0)+'</td><td class="col-r">'+fmtEscDmg(st.dmgGuard|0,st.dmgGuardShield|0)+'</td>'):'')+
              '<td class="col-r col-score">'+(st.score|0)+'</td>';
            tb.appendChild(tr);
          });
          tbl.appendChild(tb);
          box.appendChild(tbl);
          return box;
        };
        grid.appendChild(buildTeamPanel(teamA,labelA,'team-a'));
        grid.appendChild(buildTeamPanel(teamB,labelB,'team-b'));
        host.appendChild(grid);
        _renderPostReport(list, mvpAgent, metaOf, labelA, labelB);
        return;
      }

      /* 经典推理 / 单阵营宽屏展板 */
      const fateOf=a=>a.alive?(a.downed?'濒死':'存活')
        :(a.deathCause==='vote'?'被驱逐':(a.deathCause==='knife'?'被刀击':
          (a.deathCause==='shot'?'被枪击':(a.deathCause==='bled'?'天亮失血':'阵亡'))));
      const box=document.createElement('div');
      box.className='end-team-box';
      const tbl=document.createElement('table');
      tbl.className='end-tbl';
      tbl.innerHTML='<thead><tr><th class="col-rank">#</th><th>成员</th><th>身份</th><th>状态</th>'+
        '<th class="col-c">K/D/A</th><th class="col-r">伤害</th><th>关键贡献</th><th class="col-r">得分</th></tr></thead>';
      const tb=document.createElement('tbody');
      list.forEach((it,idx)=>{
        const a=it.a, st=it.st;
        const m=metaOf(it,idx);
        const isMe=(!G.spectMode&&a===G.me);
        const isMvp=(a===mvpAgent);
        const tr=document.createElement('tr');
        if(isMe)tr.className='end-row-me';
        else if(isMvp)tr.className='end-row-mvp';
        const bHtml=(isMe?'<span class="end-badge end-badge-me">你</span>':'')+
          (isMvp?'<span class="end-badge end-badge-mvp">MVP</span>':'')+
          (m.title?'<span class="end-badge end-badge-title">'+_escHtml(m.title)+'</span>':'');
        tr.innerHTML='<td class="col-rank">'+(idx+1)+'</td>'+
          '<td class="col-name">'+_escHtml(tagName(a))+bHtml+'</td>'+
          '<td style="color:'+m.campCol+';white-space:nowrap">'+_escHtml(m.camp)+'</td>'+
          '<td style="color:'+(a.alive&&!a.downed?SKPal.endAlive:SKPal.endDead)+';white-space:nowrap">'+fateOf(a)+'</td>'+
          '<td class="col-c">'+(st.k|0)+'/'+(st.d|0)+'/'+(st.a|0)+'</td>'+
          '<td class="col-r">'+(st.dmg|0)+'</td>'+
          '<td class="col-extra">'+_escHtml(m.extras.join(' · ')||'—')+'</td>'+
          '<td class="col-r col-score">'+(st.score|0)+'</td>';
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      box.appendChild(tbl);
      host.appendChild(box);
      _renderPostReport(list, mvpAgent, metaOf, '人类方', '内鬼方');
    }
    /* 下半区战后战报与复盘区（100% 读取本局真实统计与 G.events） */
    function _renderPostReport(list, mvpAgent, metaOf, labelA, labelB){
      const cmpEl=document.getElementById('e-team-cmp');
      const cmpSub=document.getElementById('e-team-cmp-sub');
      const myEl=document.getElementById('e-my-card');
      const myRankTag=document.getElementById('e-my-rank-tag');
      const mvpEl=document.getElementById('e-mvp-card');
      const tlEl=document.getElementById('e-timeline');
      if(!cmpEl||!myEl||!mvpEl||!tlEl)return;

      const teamA=list.filter(it=>!it.a.alien);
      const teamB=list.filter(it=>!!it.a.alien);
      const sumOf=(arr,fn)=>arr.reduce((s,it)=>s+(fn(it)||0),0);
      const stMode=G.modeState||{};
      let objLbl='目标贡献', objA=0, objB=0;
      if(G.extMode==='control'){
        objLbl='热点占点分'; objA=Math.floor(stMode.humScore||0); objB=Math.floor(stMode.aliScore||0);
      }else if(G.extMode==='demolition'){
        objLbl='回合胜场'; objA=stMode.blueScore|0; objB=stMode.redScore|0;
      }else if(G.extMode==='escort'){
        objLbl='巡检进度%'; objA=Math.round((stMode.vipProg||0)*100); objB=Math.max(0,100-objA);
      }else{
        objA=sumOf(teamA,it=>(it.a._siteScore|0)+(it.st.task|0)+(it.st.revive|0)+(it.st.crate|0)+(it.st.voteOk|0));
        objB=sumOf(teamB,it=>(it.a._siteScore|0)+(it.st.sab|0)+(it.st.infect|0));
      }
      const kA=sumOf(teamA,it=>it.st.k|0), kB=sumOf(teamB,it=>it.st.k|0);
      const dA=sumOf(teamA,it=>it.st.dmg|0), dB=sumOf(teamB,it=>it.st.dmg|0);
      const scA=sumOf(teamA,it=>it.st.score|0), scB=sumOf(teamB,it=>it.st.score|0);
      if(cmpSub)cmpSub.textContent=labelA+' vs '+labelB;
      const cmpRows=[
        {lbl:objLbl, a:objA, b:objB},
        {lbl:'总击杀', a:kA, b:kB},
        {lbl:'总伤害', a:dA, b:dB},
        {lbl:'总得分', a:scA, b:scB}
      ];
      cmpEl.innerHTML=cmpRows.map(r=>{
        const tot=Math.max(0,r.a)+Math.max(0,r.b);
        const pa=tot>0?Math.round(Math.max(0,r.a)*100/tot):50;
        const pb=100-pa;
        return '<div class="end-cmp-row">'+
          '<span class="end-cmp-val-a">'+r.a+'</span>'+
          '<div class="end-cmp-mid"><span class="end-cmp-lbl">'+_escHtml(r.lbl)+'</span>'+
          '<div class="end-cmp-bar"><div class="end-cmp-fill-a" style="width:'+pa+'%"></div>'+
          '<div class="end-cmp-fill-b" style="width:'+pb+'%"></div></div></div>'+
          '<span class="end-cmp-val-b">'+r.b+'</span></div>';
      }).join('');

      /* 我的战报 */
      let myIdx=list.findIndex(it=>!G.spectMode&&it.a===G.me);
      const isSpectFocus=(myIdx<0);
      if(myIdx<0)myIdx=0;
      const myIt=list[myIdx];
      if(myIt){
        const a=myIt.a, st=myIt.st, m=metaOf(myIt,myIdx);
        const myTeam=a.alien?teamB:teamA;
        const myTeamDmg=sumOf(myTeam,it=>it.st.dmg|0);
        const dmgShare=myTeamDmg>0?Math.round((st.dmg||0)*100/myTeamDmg):0;
        const myObj=(a._siteScore|0)+(st.task|0)+(st.revive|0)+(st.crate|0)+(st.infect|0)+(st.sab|0)+(st.voteOk|0);
        const kdStr=(st.k|0)+' / '+(st.d|0);
        if(myRankTag)myRankTag.textContent=(isSpectFocus?'观战焦点 · ':'')+_escHtml(tagName(a))+' · 第 '+(myIdx+1)+'/'+list.length+' 名';
        const medals=[];
        if(a===mvpAgent)medals.push('本局 MVP');
        if(m.title)medals.push(m.title);
        if(dmgShare>=25&&(st.dmg|0)>0)medals.push('火力核心 '+dmgShare+'%');
        if((st.d|0)===0&&(st.score|0)>0)medals.push('零阵亡');
        if((st.revive|0)>=2)medals.push('战场救护');
        const medalHtml=medals.length
          ? medals.map(x=>'<span class="end-medal">'+_escHtml(x)+'</span>').join('')
          : '<span class="end-medal end-medal-muted">常规出勤</span>';
        myEl.innerHTML='<div class="end-my-grid"'+(G.extMode==='escort'?' style="grid-template-columns:repeat(7,minmax(0,1fr))"':'')+'>'+
          '<div class="end-kpi gold"><span>排名</span><b>#'+(myIdx+1)+'/'+list.length+'</b></div>'+
          '<div class="end-kpi"><span>K / D</span><b>'+kdStr+'</b></div>'+
          '<div class="end-kpi"><span>总伤害</span><b>'+(st.dmg|0)+'</b></div>'+
          (G.extMode==='escort'?('<div class="end-kpi"><span>对博士伤害</span><b>'+fmtEscDmg(st.dmgVip|0,st.dmgVipShield|0)+'</b></div><div class="end-kpi"><span>对护卫伤害</span><b>'+fmtEscDmg(st.dmgGuard|0,st.dmgGuardShield|0)+'</b></div>'):'')+
          '<div class="end-kpi"><span>目标贡献</span><b>'+myObj+'</b></div>'+
          '<div class="end-kpi"><span>全队伤害占比</span><b>'+dmgShare+'%</b></div>'+
          '</div><div class="end-medals">'+medalHtml+'</div>';
      }else{
        myEl.innerHTML='<div class="end-tl-empty">暂无个人战绩数据</div>';
      }

      /* MVP 焦点卡 */
      const mvpIt=(mvpAgent&&list.find(it=>it.a===mvpAgent))||list[0];
      if(mvpIt){
        const a=mvpIt.a, st=mvpIt.st, m=metaOf(mvpIt,list.indexOf(mvpIt));
        const avaCol=a.color||m.campCol||SKPal.endGoldDim;
        const numTxt=(a.i!=null)?('#'+(a.i+1)):'M';
        const extraTxt=m.extras.length?(' · '+m.extras.join(' / ')):'';
        mvpEl.innerHTML='<div class="end-mvp-ava" style="background:'+_escHtml(avaCol)+'">'+_escHtml(numTxt)+'</div>'+
          '<div class="end-mvp-info">'+
          '<div class="end-mvp-name"><span>'+_escHtml(tagName(a))+'</span>'+
          '<span class="end-badge end-badge-mvp">MVP</span>'+
          '<span class="end-badge end-badge-title" style="color:'+m.campCol+'">'+_escHtml(m.camp)+'</span>'+
          (m.title?'<span class="end-badge end-badge-title">'+_escHtml(m.title)+'</span>':'')+
          '</div>'+
          '<div class="end-mvp-stats">'+
          '<span>得分<b>'+(st.score|0)+'</b></span>'+
          '<span>K/D/A<b>'+(st.k|0)+'/'+(st.d|0)+'/'+(st.a|0)+'</b></span>'+
          '<span>伤害<b>'+(st.dmg|0)+'</b></span>'+
          (extraTxt?'<span>'+_escHtml(extraTxt)+'</span>':'')+
          '</div></div>';
      }else{
        mvpEl.innerHTML='<div class="end-tl-empty">暂无 MVP 数据</div>';
      }

      /* 本局关键事件流（点击可跳转复盘并高亮） */
      tlEl.innerHTML='';
      const rawEvs=Array.isArray(G.events)?G.events:[];
      const keyItems=[];
      const streakByActor={};
      let firstKillDone=false;
      for(let i=0;i<rawEvs.length;i++){
        const ev=rawEvs[i];
        if(!ev||!ev.kind)continue;
        const k=ev.kind;
        const actor=ev.actor!=null&&G.agents[ev.actor]?G.agents[ev.actor]:null;
        const victim=ev.victim!=null&&G.agents[ev.victim]?G.agents[ev.victim]:null;
        const tStr=(typeof ev.t==='number'&&isFinite(ev.t))?_fmtDuration(ev.t):(ev.night?('第'+ev.night+'夜'):'—');
        let tag='', cls='', txt='';
        if(k==='kill'||k==='knife'||k==='shoot'){
          if(ev.victim!=null)streakByActor[ev.victim]=0;
          if(ev.actor!=null){
            streakByActor[ev.actor]=(streakByActor[ev.actor]||0)+1;
            const sk=streakByActor[ev.actor];
            if(!firstKillDone){
              firstKillDone=true; tag='首杀'; cls='streak';
            }else if(sk>=2){
              tag=sk===2?'双杀':(sk===3?'三杀':(sk+'连杀')); cls='streak';
            }else{
              tag='击杀'; cls='kill';
            }
          }else{
            tag='阵亡'; cls='kill';
          }
          const rm=ev.room?(roomNameById(ev.room)||ev.room):'';
          txt=(actor?tagName(actor):'环境')+' 击倒 '+(victim?tagName(victim):'目标')+(rm?(' · '+rm):'');
        }else if(k==='hot_rotate'){
          tag='热点'; cls='obj';
          txt='热点轮换至 '+(ev.room?(roomNameById(ev.room)||ev.room):('#'+(ev.idx|0)));
        }else if(k==='demolition_round'){
          tag='回合'; cls='obj';
          txt='第 '+(ev.round|0)+' 回合 '+(ev.winner==='blue'?'建制军':'反叛军')+'胜（'+(ev.blue|0)+':'+(ev.red|0)+'）';
        }else if(k==='escape_breaker'){
          tag='电闸'; cls='obj';
          txt='应急电闸启动（'+(ev.done|0)+'/'+(ev.need||2)+'）';
        }else if(k==='escape_exit'||k==='extract'){
          tag='撤离'; cls='obj';
          txt=(actor?tagName(actor):'成员')+' 成功撤离';
        }else if(k==='exile'){
          tag='放逐'; cls='kill';
          const tg=ev.target>=0&&G.agents[ev.target]?G.agents[ev.target]:null;
          txt=tg?(tagName(tg)+' 被会议放逐'):'本轮会议无人被放逐';
        }else if(k==='revive'){
          tag='救治'; cls='obj';
          txt=(actor?tagName(actor):'无人机')+' 救起 '+(victim?tagName(victim):'队友');
        }else if(k==='game_end'){
          tag='终局'; cls='streak';
          txt=String(ev.why||'对局结束');
        }else{
          continue;
        }
        keyItems.push({tStr,tag,cls,txt,ev});
      }
      const shown=keyItems.slice(-8); /* V4.7：全屏结算单页展示最近 8 条关键事件，消除内部滚动框 */
      if(!shown.length){
        tlEl.innerHTML='<div class="end-tl-empty">本局暂无关键事件记录</div>';
      }else{
        shown.forEach(item=>{
          const btn=document.createElement('button');
          btn.type='button';
          btn.className='end-tl-item';
          btn.innerHTML='<span class="end-tl-t">'+_escHtml(item.tStr)+'</span>'+
            '<span class="end-tl-tag '+item.cls+'">'+_escHtml(item.tag)+'</span>'+
            '<span class="end-tl-txt">'+_escHtml(item.txt)+'</span>';
          btn.onclick=()=>{
            tlEl.querySelectorAll('.end-tl-item.active').forEach(el=>el.classList.remove('active'));
            btn.classList.add('active');
            if(global.SKReplay){
              global.SKReplay.open(replayData());
              if(typeof global.SKReplay.seek==='function'){
                const pt=item.ev.pt!=null?item.ev.pt:(typeof item.ev.t==='number'?item.ev.t:null);
                if(pt!=null)global.SKReplay.seek(pt, item.ev.room||undefined, item.ev.x, item.ev.y);
              }
            }
          };
          tlEl.appendChild(btn);
        });
      }
    }
    function renderEndTables(){
      renderScoreboard();
      const ids=document.getElementById('e-ids'), vs=document.getElementById('e-votes'), extraWrap=document.getElementById('e-deduct-extra');
      /* 2026-12-23 文案分模式收口：身份 / 投票两块是社交推理（经典局 / 盲鬼局）专属；
         非推理模式优先读模式 endMeta，隐藏身份与投票块并将全部纵向空间让给双栏战绩表 */
      const _miEnd=G.extMode?_extImpl():null;
      const _endMeta=(_miEnd&&_miEnd.endMeta)?_miEnd.endMeta(_extCtx(),!!G.overWin,G.overWhy):null;
      const socialClassic = _endMeta ? (!_endMeta.hideIdentity && !_endMeta.hideVotes) : (!G.extMode && !G.brawlMode && !G.bioMode);
      const showIds = _endMeta ? !_endMeta.hideIdentity : socialClassic;
      const showVotes = _endMeta ? !_endMeta.hideVotes : socialClassic;
      const hideBlk = (el, show) => {
        if (!el || !el.closest) return;
        const blk = el.closest('.eblk');
        if (blk) blk.style.display = show ? '' : 'none';
      };
      hideBlk(ids, showIds); hideBlk(vs, showVotes);
      if (extraWrap) extraWrap.style.display = (showIds || showVotes) ? '' : 'none';
      if (!showIds && !showVotes) {
        if (ids) ids.innerHTML = '';
        if (vs) vs.innerHTML = '';
        return;
      }
      /* 击杀方式必须分枪/刀（2026-11-20 用户裁定）：枪致死写「枪击」，
         刀致死才写「刀击」。`bled` 是濒死拖到天亮失血，伤口来源仍记在 woundCause 上，
         所以它也要按那一刀/那一枪来写，不能笼统说成「死亡」。 */
      const killWord=a=>{
        const m=a.deathCause==='shot'?'shot':a.deathCause==='knife'?'knife':
          (a.deathCause==='bled'?(a.woundCause==='shot'?'shot':'knife'):null);
        return m==='shot'?'枪击':(m==='knife'?'刀击':null);
      };
      const fateOf=a=>a.alive?(a.downed?(G.brawlMode?'阵亡':'濒死'):'存活')
        :(a.deathCause==='vote'?'被驱逐':(a.deathCause==='knife'?'被刀击':
          (a.deathCause==='shot'?'被枪击':(a.deathCause==='bled'?'天亮失血':'死亡'))));
      const add=(host,cls,text)=>{
        const s=document.createElement('span');s.className='chip '+cls;s.textContent=text;
        host.appendChild(s);return s;};
      if(ids){
        ids.innerHTML='';
        for(const a of G.agents){
          const row=document.createElement('div');row.className='row';
          const roleTag=G.bioMode
            ?(a._bioMother?' · 母体':(a._bioWasHero?' · 人类英雄':(a.alien?' · 僵尸':' · 人类')))
            :(a.alien?' · 内鬼':' · 人类');
          add(row,a.alien?'ali':'hum',tagName(a)+roleTag);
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
    /* 2026-12-23 结算文案按模式收口：标题与摘要不再让经典「人类/内鬼」「维修/夜/幽灵修故障」串到别的模式 */
    function modeEndTitle(win){
      if (G.extMode) {
        const _mi = _extImpl();
        if (_mi && _mi.endMeta) {
          const em = _mi.endMeta(_extCtx(), !!win, G.overWhy);
          if (em && em.title) return em.title;
        }
      }
      if (G.extMode === 'control' || G.extMode === 'demolition') return win ? '建制军胜利' : '反叛军胜利';
      if (G.extMode === 'escort') return win ? '护卫方胜利' : '伏击方胜利';
      if (G.extMode === 'extract') return win ? '撤离成功' : '撤离失败';
      if (G.extMode === 'escape') return win ? '幸存者胜利' : '猎手胜利';
      if (G.extMode === 'br') return win ? '失压大乱斗 · 胜利' : '失压大乱斗 · 结束';
      if (G.extMode === 'boss') return win ? '围剿成功' : '围剿失败';
      if (G.bioMode) return win ? '人类胜利' : '僵尸胜利';
      if (G.brawlMode) return win ? '人类胜利' : '内鬼胜利';
      return win ? '人类胜利' : '内鬼胜利';
    }
    function modeEndSummary(win, why){
      if (G.extMode) {
        const _mi = _extImpl();
        if (_mi && _mi.endMeta) {
          const em = _mi.endMeta(_extCtx(), !!win, why);
          if (em && em.summary) return em.summary;
        }
      }
      const st = G.modeState || {};
      const base = String(why || '');
      if (G.extMode === 'demolition') {
        return base + ' · 建制军 ' + (st.blueScore | 0) + ' : ' + (st.redScore | 0) + ' 反叛军 · 共 ' + (st.round | 0) + ' 回合';
      }
      if (G.extMode === 'control') {
        const c0 = (SKSanity.MODES_EXT && SKSanity.MODES_EXT.control) || {};
        const total = c0.durSec || 480;
        const used = Math.max(0, Math.round(total - (st.timeLeft || 0)));
        return base + ' · 建制军 ' + Math.floor(st.humScore || 0) + ' : ' + Math.floor(st.aliScore || 0) + ' 反叛军 · 用时 ' + used + 's';
      }
      if (G.extMode === 'escort') {
        const c0 = (SKSanity.MODES_EXT && SKSanity.MODES_EXT.escort) || {};
        let vip = null;
        for (let i = 0; i < G.agents.length; i++) if (G.agents[i] && G.agents[i]._isVip) { vip = G.agents[i]; break; }
        const hp = vip ? Math.max(0, vip._extHp | 0) : 0;
        const hpMax = vip ? Math.max(1, vip._extHpMax || c0.vipHp || 3000) : (c0.vipHp || 3000);
        return base + ' · 博士 ' + hp + '/' + hpMax + ' · 巡检 ' + Math.round((st.vipProg || 0) * 100) + '%';
      }
      if (G.extMode === 'extract') {
        return base + ' · 成功撤离 ' + (st.extractedCount || 0) + ' 人 · 你的物资 $' + ((G.me && G.me._bagVal) || 0);
      }
      if (G.extMode === 'escape') {
        return base + ' · 已逃生 ' + (st.escapedCount | 0) + ' 人 · 应急电闸 ' + (st.breakersDone | 0) + '/' + (st.breakerNeed || 2);
      }
      if (G.extMode === 'br') {
        const alive = G.agents.filter(function (a) { return a.alive && !a.downed; }).length;
        return base + ' · 存活 ' + alive + '/' + G.agents.length + ' · 用时 ' + Math.round(st.elapsed || 0) + 's';
      }
      if (G.extMode === 'boss') {
        let aliveMobs = 0, totalMobs = 0;
        const mobs = st.mobs || [];
        for (let i = 0; i < mobs.length; i++) {
          const m = mobs[i];
          if (!m) continue;
          totalMobs++;
          if (m.alive) aliveMobs++;
        }
        return base + ' · 已清除 ' + (totalMobs - aliveMobs) + '/' + totalMobs + ' 目标 · 用时 ' + Math.round(st.elapsed || 0) + 's';
      }
      if (G.bioMode) {
        const el = G.brawlEndless ? Math.max(0, Math.floor(G.brawlT || 0))
          : Math.max(0, Math.round((G.brawlDur || 90) - (G.brawlT || 0)));
        return base + ' · 存活 ' + el + 's';
      }
      if (G.brawlMode) {
        return base + ((G.brawlKills | 0) > 0 ? (' · 总击倒 ' + (G.brawlKills | 0) + ' 次') : '')
          + (G.brawlEndless ? (' · 无尽守卫已坚持 ' + Math.floor(G.brawlT || 0) + 's') : '');
      }
      const stt = G.stats || {};
      return base + ' · 维修 ' + G.prog + '/' + WIN_PTS + ' · 第 ' + G.night + ' 夜'
        + ' · 无人机救治 ' + (stt.medbotRevives || 0) + ' 次 · 幽灵任务 ' + (stt.ghostTasks || 0) + ' 个';
    }
    function endGame(win,why){
      if(G.over)return;
      G.over=true; G.overWhy=why; G.overWin=!!win;
      logEvent('game_end',{win:!!win,why:why,prog:G.prog,nights:G.night});
      stopChatter();
      releaseAllDrags(true);
      if(global.SKMiniGame&&SKMiniGame.isOpen())SKMiniGame.close();
      if(G.me)G.me._mg=false;
      closeBodyCard();
      closeCams(true);closePipePick(true);
      closeWheel(true);
      if(G.meet){ clearMeetingTimer(); G.meet=null; document.getElementById('meet').classList.add('hide'); }
      document.getElementById('end').classList.remove('hide');
      /* 结算卡同样要给 DEV / 旁观横栏让位，否则标题被压住（T3） */
      if(!G.simMode)syncDevUi();
      document.getElementById('e-t').textContent=modeEndTitle(!!win);
      document.getElementById('e-s').textContent=modeEndSummary(!!win,why);
      if(!G.simMode)_renderEndHeader(!!win,why);
      if(win)SND.win(); else SND.lose();
      finalizeScores(!!win);
      if(!G.simMode)renderEndTables();          /* 批量模拟不碰 DOM */
    }
    
    /* ---------------- 报告 / 会议 / 投票（已拆至 js/engine/meeting.js#SKMeeting） ---------------- */
    const MEET_TPL_KINDS = global.SKMeeting.MEET_TPL_KINDS;
    let _meeting = null;
    function _ensureMeeting(){
      if(_meeting)return _meeting;
      _meeting=SKMeeting.create({
        getG:()=>G,getSND:()=>SND,getDead:()=>DEAD,getSimRun:()=>SIM_RUN,
        getTestRun:()=>TEST_RUN,getSimNoDiscuss:()=>SIM_NO_DISCUSS,getGameMode:()=>GAME_MODE,
        inCorr, roomAt, roomIdAt, roomNameById, roomIdOfName, pipeRoomIds, isPipeRoom, syncDevUi, refreshLight, closePipePick, closeCams, clearSabSpots, closeSabPick, logEvent, reliaOf, reliaAdd, emoAdd, grudgeAdd, trustAdd, emotionOf, isPatron, credAdd, topCred, obeyTrustMul, warmAdd, settleAccountability, recordClaim, defenseNote, witnessCtxMul, isMate, isMyMate, bodyWound, bodyInfo, releaseAllDrags, die, dawn, resetBots, checkWin, closeWheel, closeBodyCard, toast, banner, topSus, crimeWindow, bodyReported, markBodyReported, nightMeetLeft, tagName, tagByName, nameOf, whenWord, parseSpeech, stopChatter, meetLater, sayStreakOK, evNow, credOf, mindReset, evPush, trustCert, susCut, checkAlibi, claimWindow, susAddContradiction, oldQuantifierWouldFire, bestSusTarget, almostFoeOf, almostFriendOf, bestAlmostTarget, bestKnownTarget, evidenceReason, pubSolidAccusers, statementRelation, hypothesisSpread, IDENTITY, hostileProb, trustScore, hostileTo, beliefOf, susAdd, bodyPos, NIGHT, MOVE_SPEED, EV_W, envEstimate, M, SKSanity, SKTrait, SKT2AI, SKLines, SKClock, MEDBOT_CHARGES, trustMirror
      });
      return _meeting;
    }
    function clearMeetingTimer(){ if(_meeting)_meeting.clearTimer(); }
    /* 全局尸体交互权限收口（仅推理模式 & 人鬼大战允许）：
       推理模式 = !extMode && !brawlMode && !bioMode；人鬼大战 = brawlMode && !bioMode && !extMode。
       生化模式与全部扩展模式（escort/control/demolition/expedition/extract/escape/boss/br 等）一律禁止尸体交互。 */
    function canInteractCorpse(g){
      if(!g)return false;
      if(g.bioMode)return false;
      if(g.extMode)return false;
      if(g.brawlMode)return true;
      return true;
    }
    function tryReport(){ if(!canInteractCorpse(G))return; if(_ctrlPrepActive()||(G&&(G.extMode==='control'||G.extMode==='demolition')))return; return _ensureMeeting().tryReport(); }
    function say(who,text,kind){ return _ensureMeeting().say(who,text,kind); }
    function clearNewLines(){ return _ensureMeeting().clearNewLines(); }
    function recomputePrior(){ return _ensureMeeting().recomputePrior(); }
    function alibiOf(a){ return _ensureMeeting().alibiOf(a); }
    function victimInfo(victim){ return _ensureMeeting().victimInfo(victim); }
    function fillTpl(a,s,ctx){ return _ensureMeeting().fillTpl(a,s,ctx); }
    function pickLine(a,arr,salt,ctx){ return _ensureMeeting().pickLine(a,arr,salt,ctx); }
    function pushEndorse(push,cands){ return _ensureMeeting().pushEndorse(push,cands); }
    function alibiLine(a,m){ return _ensureMeeting().alibiLine(a,m); }
    function accuseLine(a,m){ return _ensureMeeting().accuseLine(a,m); }
    function decideHumanDefend(cands){ return _ensureMeeting().decideHumanDefend(cands); }
    function startChatter(m){ return _ensureMeeting().startChatter(m); }
    function playerTalk(text){ return _ensureMeeting().playerTalk(text); }
    function meetTemplateText(kind,t,roomId,when){ return _ensureMeeting().meetTemplateText(kind,t,roomId,when); }
    function sendPlayerSpeech(text){ return _ensureMeeting().sendPlayerSpeech(text); }
    function openMeeting(kind,reporter,victim){ return _ensureMeeting().openMeeting(kind,reporter,victim); }
    function targetDistMul(h){ return _ensureMeeting().targetDistMul(h); }
    function hostileWeight(a,t){ return _ensureMeeting().hostileWeight(a,t); }
    function alienSocialPick(a,pool,heatMap){ return _ensureMeeting().alienSocialPick(a,pool,heatMap); }
    function alienFrameTarget(liar,targets){ return _ensureMeeting().alienFrameTarget(liar,targets); }
    function voteLean(a){ return _ensureMeeting().voteLean(a); }
    function deliverTestimony(m,byId){ return _ensureMeeting().deliverTestimony(m,byId); }
    function startVote(){ return _ensureMeeting().startVote(); }
    function voteThreshold(){ return _ensureMeeting().voteThreshold(); }
    function closeVote(){ return _ensureMeeting().closeVote(); }
    function finishMeeting(){ return _ensureMeeting().finishMeeting(); }
    function checkTerminator(){ return _ensureMeeting().checkTerminator(); }
    function lastAlienEvo(a){ return _ensureMeeting().lastAlienEvo(a); }
    function checkAlienEvolution(onNightStart){ return _ensureMeeting().checkAlienEvolution(onNightStart); }
    function startNight(inc){ return _ensureMeeting().startNight(inc); }
    /* ---------------- 玩家输入 ---------------- */
    const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
    let VIEW={s:10,ox:0,oy:0},dpr=window.devicePixelRatio||1;
    /* 鼠标屏幕坐标（2026-12-21 指向修复）：瞄准必须按「光标在屏幕上的位置」每帧换算成世界坐标，
       不能只在 mousemove 时把世界坐标存死 —— 相机跟随玩家移动后，旧世界点会相对角色转动，
       导致出刀/出枪范围指示器随移动自动偏转、与实际指向不符。 */
    let MOUSE_SX=null, MOUSE_SY=null;
    /* 视窗：跟随模式只给 23 米宽，全图模式才铺满。
       这是「保留相机跟随」这条要求的落点 —— 平时看不到全船，只锁自己周围一小块。

       **这里的数字就是"相机高度"**：引擎是纯 2D 正交投影（SX=x*s+ox，没有真正的
       高度轴），所以"镜头高低"等价于"一屏看多少格"——数字越小 = 镜头越近 =
       人和家具越大。2026-11-01 从 30 降到 23：用户反馈默认视角太高、地图和人
       都显小。想再调就只改这一个数，别去动 SX/SY。 */
    /* 屏幕可视宽度（米）：19 → **21**（2026-11-02 用户体验调研：视野偏窄，
       98×94 的船上只能看到 1/5 宽，找路全靠小地图）。只放宽镜头，不改视野规则。 */
    const VIEW_TILES=21;
    function resize(){
      const rawDpr=window.devicePixelRatio||1;
      const isMob=!!(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);
      /* 手机端封顶 1920×1080；桌面高分屏封顶 DPR ≤ 1.5 且 ≤ 2560×1440，显著减轻 GPU 像素填充压力防掉帧 */
      dpr=isMob
        ? Math.min(rawDpr, 2, 1920/Math.max(innerWidth,1), 1080/Math.max(innerHeight,1))
        : Math.min(rawDpr, 1.5, 2560/Math.max(innerWidth,1), 1440/Math.max(innerHeight,1));
      cv.width=Math.max(1,Math.round(innerWidth*dpr));
      cv.height=Math.max(1,Math.round(innerHeight*dpr));
      ctx.setTransform(dpr,0,0,dpr,0,0);
      let s;
      if(G&&G.camMode==='map') s=Math.min(innerWidth/M.bounds.w,innerHeight/M.bounds.h)*0.94;
      else s=innerWidth/VIEW_TILES;
      VIEW.s=s;VIEW.ox=0;VIEW.oy=0;
      if(_render)_render.resetPat();
      updateCamera();
    }
    function syncAimToPointer(){
      if(MOUSE_SX==null||MOUSE_SY==null||!G)return;
      if(global.SKTouch&&SKTouch.isTouchMode&&SKTouch.isTouchMode())return;
      G.aimX=(MOUSE_SX-VIEW.ox)/VIEW.s;
      G.aimY=(MOUSE_SY-VIEW.oy)/VIEW.s;
    }
    function updateCamera(){
      const s=VIEW.s, mw=M.bounds.w*s, mh=M.bounds.h*s;
      if(G&&G.camMode==='map'){
        VIEW.ox=(innerWidth-mw)/2; VIEW.oy=(innerHeight-mh)/2; syncAimToPointer(); return;
      }
      const f=G?camFocus():{x:0,y:0};
      const alpha=(G&&typeof G._interpAlpha==='number')?G._interpAlpha:1;
      let fx=f.x, fy=f.y;
      if(f._px!=null&&f._py!=null&&Math.hypot(f.x-f._px,f.y-f._py)<=2.5){
        fx=f._px+(f.x-f._px)*alpha;
        fy=f._py+(f.y-f._py)*alpha;
      }
      if(G&&!G.spectMode&&G.me&&f===G.me){
        const ab=G._adsBlend||0;
        let tpx=0, tpy=0;
        if(ab>0.005&&MOUSE_SX!=null&&MOUSE_SY!=null){
          const dx=MOUSE_SX-innerWidth/2, dy=MOUSE_SY-innerHeight/2;
          const distPx=Math.hypot(dx,dy);
          if(distPx>8){
            const frac=Math.min(1,distPx/(Math.max(1,s)*4.5));
            const peekTiles=1.5*frac*ab;
            tpx=(dx/distPx)*peekTiles;
            tpy=(dy/distPx)*peekTiles;
          }
        }
        G._camPeekX=(G._camPeekX||0)+(tpx-(G._camPeekX||0))*0.22;
        G._camPeekY=(G._camPeekY||0)+(tpy-(G._camPeekY||0))*0.22;
        if(Math.abs(G._camPeekX)<0.002&&tpx===0)G._camPeekX=0;
        if(Math.abs(G._camPeekY)<0.002&&tpy===0)G._camPeekY=0;
        fx+=G._camPeekX;
        fy+=G._camPeekY;
      }
      let ox=innerWidth/2-fx*s, oy=innerHeight/2-fy*s;
      ox = mw>innerWidth ? Math.min(0,Math.max(innerWidth-mw,ox)) : (innerWidth-mw)/2;
      oy = mh>innerHeight ? Math.min(0,Math.max(innerHeight-mh,oy)) : (innerHeight-mh)/2;
      VIEW.ox=ox; VIEW.oy=oy;
      syncAimToPointer();
    }
    const _winListeners=[];
    function addWinListener(ev,fn,opts){
      addEventListener(ev,fn,opts);
      _winListeners.push([global,ev,fn,opts]);
    }
    function addDocListener(ev,fn,opts){
      document.addEventListener(ev,fn,opts);
      _winListeners.push([document,ev,fn,opts]);
    }
    addWinListener('resize',()=>{if(DEAD||!G)return;resize();if(_render)_render.resetPat();});
    const SX=x=>x*VIEW.s+VIEW.ox, SY=y=>y*VIEW.s+VIEW.oy;
    const WX=x=>(x-VIEW.ox)/VIEW.s, WY=y=>(y-VIEW.oy)/VIEW.s;
    
    /* 点地面移动（2026-11-02 抽出成函数，供 DOM 事件与门禁钩子共用）：
       走不通时给出**禁止符号 + 文字提示** —— 以前是"点了完全没反应"，新手会以为卡了。 */
    function clickAt(tx,ty){
      const me=G.me;
      if(_ctrlPrepActive())return {ok:false}; /* 开局准备期原地待命，不响应点地移动 */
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
    let CONTROL_MODE=(global.SKSettings&&global.SKSettings.get&&global.SKSettings.get().controlMode==='wasd')?'wasd':'click';
    const kUse=()=>'E';
    const kAtk=()=>CONTROL_MODE==='wasd'?'右键/Q':'Q';
    const kSht=()=>CONTROL_MODE==='wasd'?'左键/空格':'空格';
    const kSrc=()=>'C';
    const kDrg=()=>'X';
    const kSab=()=>'Z';
    const WASD={w:false,a:false,s:false,d:false};
    const clearWasd=()=>{WASD.w=WASD.a=WASD.s=WASD.d=false;};
    const _resetInputState=()=>{if(DEAD||!G)return;clearWasd();G.tabBoard=false;G._fireHeld=false;G._adsHeld=false;if(G.me){G.me._nadeCharge=null;G.me._knifeCharge=null;G.me._ads=false;}};
    addWinListener('blur',_resetInputState);
    addDocListener('visibilitychange',()=>{if(document.hidden)_resetInputState();});
    function canAds(a){
      if(!G||G.spectMode||G.paused||G.over||G.meet||G.inspect||G.camView||G.pipePick||G.sabPick||G.wheel)return false;
      if(_ctrlPrepActive())return false;
      if(!a||!a.alive||a.downed||a.detained||(a.stunT||0)>0)return false;
      if(a._nadeCharge||(a._activeSlot>=3&&a._activeSlot<=5))return false;
      /* 大乱斗内鬼与生化僵尸无枪，右键保留出刀 */
      if((G.brawlMode||G.bioMode)&&a.alien)return false;
      if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G))return true;
      if(G.extMode==='escort'&&!a._isVip)return true;
      if((G.brawlMode||G.bioMode)&&!a.alien)return true;
      return (a.bullet|0)>0;
    }
    /* 生化普通人类投掷物蓄力起点（2027-01-02 提取）：G 键按下与开火键（左键/空格/触控）按下共用，
       语义 = 选中当前栏位投掷物并进入蓄力；空袋给出 Z 补给包口径提示（生化 X 实为伤害升级，旧提示误导） */
    function startBioNadeCharge(){
      const me=G.me;
      if(!me||me.alien||me._brawlUlt||!me.alive||me.downed||me.detained)return false;
      const _slot=(me._activeSlot>=3&&me._activeSlot<=5)?me._activeSlot:0;
      const _tm={3:'grenade',4:'molotov',5:'smoke'};
      const _tt=(_slot&&_tm[_slot])||me._throwType||'grenade';
      const _bag=me._throwBag||{};
      if((_bag[_tt]|0)<=0){
        toast('该投掷物已用完 · 按 Z 花 50 积分买补给包（备弹 +20 并补满三栏投掷物）');
        return false;
      }
      me._throwType=_tt;
      me._activeSlot=(_tt==='molotov')?4:((_tt==='smoke')?5:3);
      me._nadeCharge={t:0,tType:_tt};
      return true;
    }
    const _wasdShootDown=(isRepeat)=>{
      if(G.bioMode&&G.me&&!G.me.alien&&G.me._brawlUlt&&G.me.alive&&!G.me.downed&&!G.me.detained&&G.me._activeSlot===2){
        if(!isRepeat){
          throwBioHeroGrenade(G.me,G.aimX,G.aimY);
          G.me._activeSlot=1;
        }
        return;
      }
      /* 生化普通人类 [3/4/5] 投掷物栏：开火键（左键/空格/触控）按下进入蓄力（与 G 键同源），松开投出；
         不置 _fireHeld，避免蓄力期间自动连发误触步枪 */
      if(G.bioMode&&G.me&&!G.me.alien&&!G.me._brawlUlt&&G.me.alive&&!G.me.downed&&!G.me.detained&&G.me._activeSlot>=3&&G.me._activeSlot<=5){
        if(!isRepeat)startBioNadeCharge();
        return;
      }
      /* 护送模式伏击方 [3] 手雷槽：开火键按下进入蓄力（与鼠标左键同源），松开投出 */
      if(G.extMode==='escort'&&G.me&&G.me.alien&&G.me.alive&&!G.me.downed&&!G.me.detained&&G.me._activeSlot===3){
        if(!isRepeat){
          const _miN=_extImpl();
          if(_miN&&_miN.onAltDown)_miN.onAltDown(_extCtx(),G.me);
        }
        return;
      }
      if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){
        G._fireHeld=true;
        if(!isRepeat)shoot(false);
        return;
      }
      shoot(false);
    };
    /* 暂停 / 覆层期间禁止任何投掷出手（BUG-03）：松键路径与 loop 帧统一用同一判据 */
    const _throwUiBlocked=()=>!!(G&&(G.paused||G.over||G.meet||G.inspect||G.camView||G.pipePick||G.sabPick||G.wheel||(global.SKBackpackOverlay&&SKBackpackOverlay.isOpen())||(global.SKSettings&&SKSettings.isOpen())||(global.SKMiniGame&&SKMiniGame.isOpen())));
    const _wasdShootUp=()=>{
      if(G)G._fireHeld=false;
      if(_throwUiBlocked()){
        if(G&&G.me){G.me._nadeCharge=null;G.me._knifeCharge=null;}
        return;
      }
      /* 护送模式伏击方 [3] 手雷槽松开开火键：投出已蓄力的手雷 */
      if(G&&G.extMode==='escort'&&G.me&&G.me._nadeCharge){
        const _miN=_extImpl();
        if(_miN&&_miN.onAltUp)_miN.onAltUp(_extCtx(),G.me);
      }
      /* 生化普通人类投掷物栏松开开火键：投出已蓄力的投掷物（与 G 松开同源，2027-01-02） */
      if(G&&G.bioMode&&G.me&&!G.me.alien&&!G.me._brawlUlt&&G.me._nadeCharge){
        bioPlayerThrowGrenade(G.me);
      }
    };
    /* V4.4+ 取消道具投掷：蓄力/预瞄阶段中断，不扣道具、不进冷却，立即恢复持枪状态。
       入口：Esc / V / 鼠标右键 / 1·2 切枪（后两者由模式 onSlotKey 清零 _nadeCharge）。 */
    function cancelPlayerNadeCharge(src){
      const me=G&&G.me;
      if(!me||!me._nadeCharge)return false;
      me._nadeCharge=null;
      me._activeSlot=(me._weaponSlot===2)?2:1;
      me._ads=false;G._adsHeld=false;
      try{ if(global.SND&&SND.click)SND.click(); }catch(_){}
      toast('已取消投掷 · 道具不扣除、不进冷却');
      return true;
    }
    function quickBuyWeaponEcon(kind){
      if(!G||!G.me||!global.SKWeaponEcon||!SKWeaponEcon.isRifleMode(G))return {ok:false,reason:'not_rifle_mode'};
      /* 护送模式接入步枪但彻底关闭积分商店：Z/X/C/V 与状态栏兑换按钮全部无效 */
      if(!SKWeaponEcon.isShopEnabled(G))return {ok:false,reason:'shop_disabled'};
      if(G.paused||G.over||G.meet||G.inspect||(_ctrlPrepActive()&&G.extMode!=='demolition'))return {ok:false,reason:'busy'};
      const me=G.me;
      if(!me.alive||me.downed||me.detained){toast('当前状态无法兑换补给');return {ok:false,reason:'incapacitated'};}
      /* ---------- 生化模式商城（2026-12-28，玩家与 AI 同规则） ----------
         Z = 补给包 50 分（备弹 +20 并补满三栏投掷物）；X = 伤害 +5；C = 血量 +60；V = 移速 +10%（各 100 分/次，上限 2 次）。
         僵尸彻底屏蔽商城。扣费/发货全部走 SKWeaponEcon.buyBioBundle / buyUpgrade 唯一入口。 */
      if(G.bioMode&&SKWeaponEcon.isAgentShopAllowed&&!SKWeaponEcon.isAgentShopAllowed(G,me)){
        toast('僵尸无法使用补给商城');
        return {ok:false,reason:'shop_disabled'};
      }
      if(G.bioMode){
        if(kind==='ammo'){
          const res=SKWeaponEcon.buyBioBundle(G,me);
          if(res.ok){
            SND.ammo();
            const bits=[];
            if(res.gained>0)bits.push('备弹 +'+res.gained);
            if(res.throws>0)bits.push('投掷物补齐 '+res.throws+' 个');
            toast('补给包已到账：'+(bits.length?bits.join(' · '):'备弹与投掷物已满')+'（余 '+res.credits+' 积分）');
          }else if(res.reason==='no_credits'){
            SND.click();toast('积分不足：补给包需 50 积分（当前 '+res.credits+'）');
          }else if(res.reason==='full'){
            SND.click();toast('备弹与三栏投掷物都已满，无需购买');
          }
          return res;
        }
        const _upgMap={upgDmg:'dmg',upgHp:'hp',upgSpd:'spd'};
        const _upgName={dmg:'伤害强化 +5',hp:'血量强化 +60',spd:'移速强化 +10%'};
        const _uk=_upgMap[kind];
        if(_uk){
          const res=SKWeaponEcon.buyUpgrade(G,me,_uk);
          if(res.ok){
            SND.interact();
            toast('强化成功：'+_upgName[_uk]+'（'+res.level+'/2 · 余 '+res.credits+' 积分）');
          }else if(res.reason==='no_credits'){
            SND.click();toast('积分不足：'+_upgName[_uk]+'需 100 积分（当前 '+res.credits+'）');
          }else if(res.reason==='maxed'){
            SND.click();toast(_upgName[_uk]+'已达上限（2/2）');
          }
          return res;
        }
        return {ok:false,reason:'unknown'};
      }
      if(kind==='ammo'||kind==='magpack'){
        const res=SKWeaponEcon.buyAmmo(G,me);
        if(res.ok){
          SND.ammo();
          toast('兑换成功：双弹匣 +'+res.gained+' 发备弹（余 '+res.credits+' 积分）');
        }else if(res.reason==='no_credits'){
          SND.click();
          toast('积分不足：两个弹匣需 100 积分（当前 '+res.credits+'）');
        }else if(res.reason==='full'){
          SND.click();
          toast('步枪弹药已满，无需兑换');
        }
        return res;
      }
      /* V4.8 商品②：道具补齐（伤害道具 +1 与战术道具 +1，各上限 2，100 积分） */
      if(kind==='lethal'||kind==='tactical'||kind==='supplies'||kind==='supply'){
        const res=(typeof SKWeaponEcon.buySupplies==='function')?SKWeaponEcon.buySupplies(G,me):{ok:false,reason:'unsupported'};
        if(res.ok){
          SND.interact();
          const _tn=(id)=>(SKWeaponEcon.THROW_NAMES&&SKWeaponEcon.THROW_NAMES[id])||'道具';
          const bits=[];
          if(res.lethalAdded>0)bits.push(_tn(res.lethal)+' +1');
          if(res.tacticalAdded>0)bits.push(_tn(res.tactical)+' +1');
          toast('道具补齐：'+(bits.length?bits.join(' · '):'已满')+'（余 '+res.credits+' 积分）');
        }else if(res.reason==='no_credits'){
          SND.click();toast('积分不足：道具补齐需 100 积分（当前 '+res.credits+'）');
        }else if(res.reason==='full'){
          SND.click();toast('伤害道具与战术道具都已满（各 2 件）');
        }else if(res.reason==='pending'){
          SND.click();toast('该道具局内暂未开放，无法补齐');
        }
        return res;
      }
      /* V4.8 商品③：护甲板（+15 不可回复额外护盾，最多 2 层，100 积分） */
      if(kind==='armor'||kind==='plate'){
        const res=(typeof SKWeaponEcon.buyArmor==='function')?SKWeaponEcon.buyArmor(G,me):{ok:false,reason:'unsupported'};
        if(res.ok){
          SND.interact();
          toast('护甲板 +1：额外护盾 +'+res.added+'（护甲 '+res.armorHp+' · '+res.plates+'/2 层 · 余 '+res.credits+' 积分）');
        }else if(res.reason==='no_credits'){
          SND.click();toast('积分不足：护甲板需 100 积分（当前 '+res.credits+'）');
        }else if(res.reason==='full'){
          SND.click();toast('护甲板已达上限（2 层 / 30 护盾）');
        }else if(res.reason==='mode_unsupported'){
          SND.click();toast('当前模式不适用护甲板');
        }
        return res;
      }
      return {ok:false,reason:'unknown'};
    }
    const _wasdAttackDown=(isRepeat)=>{
      if(G.bioMode&&G.me&&!G.me.alien&&G.me._brawlUlt&&G.me.alive&&!G.me.downed){
        if(!isRepeat)throwBioHeroGrenade(G.me,G.aimX,G.aimY);
        return;
      }
      if(G.brawlMode&&G.me&&G.me.alien&&G.me.alive&&!G.me.downed&&!G.me.detained){
        if((G.me._brawlThrowCD||0)>0){if(!isRepeat)attack();return;}
        /* 仅在按住满 0.2s 后才真正进入蓄力（减速+蓄力条），快速点按松手直接出刀 */
        if(!isRepeat&&!G.me._knifeCharge)G.me._knifeCharge={t:0,charging:false,fired:false};
        return;
      }
      attack();
    };
    const _wasdAttackUp=()=>{
      if(!G.me||!G.me._knifeCharge)return;
      const h=G.me._knifeCharge;G.me._knifeCharge=null;
      if(!h.fired)attack();
    };
    cv.addEventListener('contextmenu',e=>{if(CONTROL_MODE==='wasd'||(G&&!G.over&&!G.meet&&canAds(G.me))||(G&&(G.extMode==='control'||G.extMode==='demolition'||G.extMode==='escort')))e.preventDefault();});
    cv.addEventListener('mousedown',e=>{
      if(DEAD||!G||G.paused||G.over||G.meet||G.inspect||G.camView||G.pipePick||G.sabPick||G.wheel)return;
      if(G.spectMode||(global.SKTouch&&SKTouch.isTouchMode()))return;
      const me=G.me;if(!me||!me.alive||me.downed||me.detained)return;
      MOUSE_SX=e.clientX;MOUSE_SY=e.clientY;
      G.aimX=WX(e.clientX);G.aimY=WY(e.clientY);
      if(e.button===2){
        if(canAds(me)){
          e.preventDefault();
          G._adsHeld=true;
          me._ads=true;
          return;
        }
        if(CONTROL_MODE==='wasd'){e.preventDefault();_wasdAttackDown(false);}
        return;
      }
      if(e.button===0&&G.extMode){
        const _miL=_extImpl();
        if(_miL&&_miL.onPrimaryDown&&_miL.onPrimaryDown(_extCtx(),me)){e.preventDefault();return;}
      }
      if(CONTROL_MODE!=='wasd')return;
      if(e.button===0){e.preventDefault();_wasdShootDown(false);}
    });
    addWinListener('mouseup',e=>{
      if(DEAD||!G||!G.me)return;
      /* BUG-03：暂停/覆层期间松键只做状态复位，不进入任何投掷/开火分支 */
      if(_throwUiBlocked()){
        G._adsHeld=false; G._fireHeld=false; G.me._ads=false; G.me._nadeCharge=null; G.me._knifeCharge=null;
        return;
      }
      if(e.button===2){
        const wasAds=!!(G._adsHeld||G.me._ads);
        G._adsHeld=false;
        G.me._ads=false;
        if(!wasAds&&CONTROL_MODE==='wasd')_wasdAttackUp();
        else if(G.me._knifeCharge)_wasdAttackUp();
        return;
      }
      if(e.button===0&&G.extMode){
        G._fireHeld=false;
        const _miL=_extImpl();
        if(_miL&&_miL.onPrimaryUp&&_miL.onPrimaryUp(_extCtx(),G.me))return;
      }
      if(CONTROL_MODE!=='wasd')return;
      if(e.button===0)_wasdShootUp();
    });
    cv.addEventListener('click',e=>{
      if(DEAD||!G||G.paused||G.over||G.meet||G.inspect||G.camView||G.pipePick||G.sabPick||G.wheel)return;
      const me=G.me;
      if(!G.spectMode){
        if(CONTROL_MODE==='wasd')return;
        if(!me.alive&&!me.ghost)return;
        if(me.downed)return;
        if(me.detained)return;
      }
      if(global.SKTouch&&SKTouch.isTouchMode()&&!G.spectMode)return;
      clickAt(WX(e.clientX),WY(e.clientY));
    });
    if(global.SKTouch){
      SKTouch.mount({
        interact:()=>{if(G&&G.brawlMode&&G.me&&G.me.alien&&G.me.alive&&!G.me.downed&&!G.me.detained&&!G.inspect){brawlAlienDash(G.me);return;}if(G&&G.inspect)closeBodyCard();else interact();},
        attack:()=>attack(),
        shoot:(isAuto)=>shoot(!!isAuto),
        aimAt:(ang)=>{if(!G||!G.me)return;G.me._faceAng=ang;const d=Math.abs(Math.cos(ang))>=Math.abs(Math.sin(ang))?(Math.cos(ang)>0?'right':'left'):(Math.sin(ang)>0?'down':'up');G.me.dir=d;G.aimX=G.me.x+Math.cos(ang)*5;G.aimY=G.me.y+Math.sin(ang)*5;},
        sabotage:()=>sabotage(),
        report:()=>tryReport(),
        search:()=>{if(G&&G.inspect)closeBodyCard();else searchBody();},
        drag:()=>toggleDrag(),
        rescue:()=>rescue(),
        pause:()=>togglePause(),
        toggleMute:()=>{SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return SND.isOn();},
        onJoyRelease:()=>{if(G&&G.me){G.me.path=null;G.me.moving=false;}}
      });
    }
    /* V4.4+ 鼠标右键：投掷蓄力中优先取消投掷（未蓄力时保留原右键行为） */
    addWinListener('contextmenu',e=>{if(G&&G.me&&G.me._nadeCharge){e.preventDefault();cancelPlayerNadeCharge('rmb');}});
    addWinListener('keydown',e=>{
      if(DEAD||!G)return;
      const k=e.key.toLowerCase();
      /* 设置面板在最上层：只允许 ESC 关闭，其余按键不落到对局 */
      if(global.SKSettings&&global.SKSettings.isOpen()){
        if(k==='escape'){e.preventDefault();global.SKSettings.close();}
        return;
      }
      /* 小游戏遮罩打开时：ESC 由 minigame.js 处理取消，避免同时触发暂停或其它动作覆盖 _doing */
      if(global.SKMiniGame&&SKMiniGame.isOpen()){
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');}
        return;
      }
      /* V4.7 全屏战备背包（B）：打开时接管全部对局按键；关闭时按 B 进入 */
      if(global.SKBackpackOverlay){
        if(SKBackpackOverlay.isOpen()){
          if(k==='escape'||k==='b'){e.preventDefault();SKBackpackOverlay.close();return;}
          if(k==='enter'&&!e.repeat){e.preventDefault();SKBackpackOverlay.confirm();return;}
          if(!e.repeat&&/^[1-5]$/.test(k)){e.preventDefault();SKBackpackOverlay.dynamicSwitch(+k-1);return;}
          e.preventDefault();
          return;
        }
        if(k==='b'&&!e.repeat&&SKBackpackOverlay.canUse(G)&&!G.paused&&!G.over&&!G.meet&&!G.inspect&&!G.wheel&&!G.sabPick&&!G.pipePick&&!G.camView&&!G.tabBoard){
          e.preventDefault();
          clearWasd();
          if(G.me){G.me._ads=false;G._adsHeld=false;}
          SKBackpackOverlay.open(G);
          return;
        }
      }
      if(k==='f2'){e.preventDefault();toggleDev();return;}
      if(k==='f8'){e.preventDefault();fpsToggle();return;}
      /* V4.2 碰撞线框审查：Alt+C 开关（默认关闭，不占 F8 帧率键） */
      if(e.altKey&&k==='c'){e.preventDefault();setCollisionDebug(!COLLISION_DEBUG);return;}
      if(k==='tab'||e.code==='Tab'){
        e.preventDefault();
        G.tabBoard=true;
        return;
      }
      if(k==='escape'){
        if(G.wheel){closeWheel();return;}
        if(G.inspect){closeBodyCard();return;}
        if(G.sabPick){closeSabPick();return;}
        if(G.pipePick){closePipePick();return;}
        if(G.camView){closeCams();return;}
        /* V4.4+ 取消投掷：蓄力中 Esc 优先中止投掷而不是暂停 */
        if(cancelPlayerNadeCharge('escape'))return;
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
      if(_ctrlPrepActive()){
        /* 开局准备期：主循环与各动作入口（shoot/attack/interact/onAltDown）已锁住移动与开火，
           这里放行 WASD 状态写入（倒计时归零按住即走）与 1-5 换装（立即换好开局投掷物），
           其余对局按键吞掉，仅保留静音。 */
        if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
        if(CONTROL_MODE==='wasd'&&(k==='w'||k==='a'||k==='s'||k==='d')){WASD[k]=true;e.preventDefault();return;}
        if(/^[1-5]$/.test(k)){
          const _miP=_extImpl();
          if(_miP&&_miP.onSlotKey){e.preventDefault();_miP.onSlotKey(_extCtx(),G.me,+k);return;}
          /* 2027-01-02 修复：bio/brawl/trio/classic 未注册 SKModes（extMode=null），准备期 1-5 曾被静默吞掉，
             「立即换好开局投掷物」对这四个模式完全失效 → 开局按 G 只会投出默认手雷。
             这里按对局期同一语义补齐：bio 英雄 1/2/3 → 枪位；bio 普通人类 3/4/5 选三栏投掷物、1/2 回枪位；
             非 ext 非 bio 模式 1/2 预切枪位、3-5 明确提示本模式无投掷物栏。 */
          const _pn=+k;
          if(G.bioMode&&G.me&&!G.me.alien&&G.me._brawlUlt){
            if(_pn===1){G.me._weaponSlot=1;G.me._activeSlot=1;SND.click();}
            else if(_pn===2||_pn===3){G.me._activeSlot=2;SND.click();}
            e.preventDefault();return;
          }
          if(G.bioMode&&G.me&&!G.me.alien){
            const _bm={3:'grenade',4:'molotov',5:'smoke'};
            if(_bm[_pn]){
              G.me._throwType=_bm[_pn];G.me._activeSlot=_pn;G.me._nadeCharge=null;SND.click();
              if(!G.spectMode)toast('已换好'+((SKSanity.THROWABLES&&SKSanity.THROWABLES[_bm[_pn]]&&SKSanity.THROWABLES[_bm[_pn]].shortName)||_bm[_pn])+'，开局按 G 投出');
              e.preventDefault();return;
            }
            if(_pn===1||_pn===2){
              /* BUG-14：准备期切枪统一走 SKWeaponEcon.switchSlot，同步 _weaponSlot/_activeSlot 与备弹镜像 */
              if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)&&typeof SKWeaponEcon.switchSlot==='function')SKWeaponEcon.switchSlot(G,G.me,_pn);
              else G.me._activeSlot=_pn;
              G.me._nadeCharge=null;SND.click();e.preventDefault();return;
            }
          } else if(G.me&&!G.me.alien&&!G.me._brawlUlt){
            if(_pn>=3){toast('本模式不使用投掷物栏（仅 1/2 切换枪位）');e.preventDefault();return;}
            if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){SKWeaponEcon.switchSlot(G,G.me,_pn);G.me._nadeCharge=null;SND.click();}
            e.preventDefault();return;
          }
          return;
        }
        /* 爆破模式 6s 买枪准备期：冻结移动与开火，但允许按 Z/X/C 正常兑换（V4.8 三件套：弹匣 / 道具补齐 / 护甲板） */
        if(G.extMode==='demolition'&&!e.repeat&&global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){
          if(k==='z'){e.preventDefault();quickBuyWeaponEcon('ammo');return;}
          if(k==='x'){e.preventDefault();quickBuyWeaponEcon('supplies');return;}
          if(k==='c'){e.preventDefault();quickBuyWeaponEcon('armor');return;}
        }
        return;
      }
      const _isRifle=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G));
      if(k==='r'){
        if(_isRifle&&G.me){
          e.preventDefault();
          if(SKWeaponEcon.startReload(G,G.me)){
            SND.interact();
            toast('正在更换步枪弹匣…');
          }else if((G.me._rifleReloadT||0)<=0){
            const _rSpec=(SKWeaponEcon.getRifleSpec&&SKWeaponEcon.getRifleSpec(G,G.me))||{magMax:20,infiniteReserve:false};
            if((G.me._rifleMag|0)>=_rSpec.magMax){
              toast(_rSpec.infiniteReserve?'超级步枪弹匣已满':'步枪弹匣已满');
            }else if(!_rSpec.infiniteReserve&&(G.me._rifleReserve|0)<=0){
              const _shopOn=!!(global.SKWeaponEcon&&SKWeaponEcon.isShopEnabled&&SKWeaponEcon.isShopEnabled(G));
              toast(_shopOn?'没有步枪备弹 · 按 Z 花 100 积分买两个弹匣':'步枪备弹已空，可按 2 切换手枪');
            }
          }
          return;
        }
        tryReport();return;
      }
      if(k==='m'){SND.setOn(!SND.isOn());toast(SND.isOn()?'音效：开':'音效：关');return;}
      /* PC 端 1-5 战术武器/道具槽位切换框架 */
      if(/^[1-5]$/.test(k)){
        const slotNum=+k;
        if(G.bioMode&&G.me&&!G.me.alien&&G.me._brawlUlt){
          if(slotNum===1){
            G.me._weaponSlot=1;G.me._activeSlot=1;SND.click();
          }else if(slotNum===2||slotNum===3){
            G.me._activeSlot=2;SND.click();
          }
          return;
        }
        /* 生化普通人类：3/4/5 选三栏投掷物（手雷/燃烧弹/烟雾弹），G 投出；1/2 仍切步枪/手枪 */
        if(G.bioMode&&G.me&&!G.me.alien){
          const _bioThrowMap={3:'grenade',4:'molotov',5:'smoke'};
          if(_bioThrowMap[slotNum]){
            G.me._throwType=_bioThrowMap[slotNum];
            G.me._activeSlot=slotNum;
            G.me._nadeCharge=null;
            SND.click();
            return;
          }
          if(slotNum===1||slotNum===2){
            SKWeaponEcon.switchSlot(G,G.me,slotNum);
            G.me._activeSlot=slotNum;
            G.me._nadeCharge=null;
            SND.click();
            return;
          }
        }
        /* BUG-13：扩展模式先交给模式 onSlotKey 判定权限（如护送 VIP 拒绝 1/2 切槽），
           模式允许后才播放点击音；未实现 onSlotKey 的扩展模式继续走下方通用步枪切槽。 */
        if(G.extMode){
          const _miS=_extImpl();
          if(_miS&&_miS.onSlotKey){
            e.preventDefault();
            const _okSlot=_miS.onSlotKey(_extCtx(),G.me,slotNum);
            if(_okSlot)SND.click();
            return;
          }
        }
        if(_isRifle&&G.me&&(slotNum===1||slotNum===2)){
          SKWeaponEcon.switchSlot(G,G.me,slotNum);
          SND.click();
        }
        /* 2027-01-02 修复：非 ext 非 bio 模式（trio/classic/brawl）没有投掷物栏与投掷入口，
           此前 3-5 会把 _activeSlot 切到空投掷栏 → 开枪被禁（_activeSlot>=3 挡枪）且无投掷可扔，
           玩家直接卡死在空栏；改为明确提示并保持原栏位。 */
        if(!G.extMode&&!G.bioMode&&slotNum>=3){
          toast('本模式不使用投掷物栏（仅 1/2 切换枪位）');
          return;
        }
        if(G.me){G.me._activeSlot=slotNum;}
        return;
      }
      /* V4.4+ 取消道具投掷：蓄力中按 V 立即中止（未蓄力时 V 不再购买烟雾弹，非生化仅保留 C 买当前战术道具） */
      if(k==='v'&&!e.repeat&&cancelPlayerNadeCharge('v')){e.preventDefault();return;}
      /* V4.8 战局内积分商城三件套：Z=两个弹匣 / X=道具补齐（伤害+战术各 1）/ C=护甲板（各 100 积分，上限 2）；生化模式保持 补给包/伤害/血量/移速 */
      if(_isRifle&&SKWeaponEcon.isShopEnabled(G)&&!e.repeat&&!(G.bioMode&&G.me&&!G.me.alien&&G.me._brawlUlt)){
        if(G.bioMode&&G.me&&G.me.alien){
          if(k==='z'||k==='x'||k==='c'||k==='v'){e.preventDefault();toast('僵尸无法使用补给商城');return;}
        }
        if(k==='z'){e.preventDefault();quickBuyWeaponEcon('ammo');return;}
        if(k==='x'){e.preventDefault();quickBuyWeaponEcon(G.bioMode?'upgDmg':'supplies');return;}
        if(k==='c'){e.preventDefault();quickBuyWeaponEcon(G.bioMode?'upgHp':'armor');return;}
        if(k==='v'){e.preventDefault();if(G.bioMode)quickBuyWeaponEcon('upgSpd');return;}
      }
      /* 2026-12-20 方案 A：双模式统一操作键，区别仅在移动方式（WASD 还是鼠标点击）。
         E 交互 / Q 出刀 / C 搜尸 / X 拖放 / Z 破坏 / 空格 开枪 / F 施救 / R 报告。 */
      if(CONTROL_MODE==='wasd'&&(k==='w'||k==='a'||k==='s'||k==='d')){WASD[k]=true;e.preventDefault();return;}
      if(k==='e'){
        if(G.brawlMode&&G.me&&G.me.alien&&G.me.alive&&!G.me.downed&&!G.me.detained){
          if(G.inspect){closeBodyCard();return;}
          if(e.repeat)return;
          G._wPress={t:performance.now(),held:false};
          return;
        }
        if(G.inspect)closeBodyCard();else interact();return;
      }
      if(k==='q'){_wasdAttackDown(e.repeat);return;}
      if(k==='g'&&!e.repeat){
        if(G.bioMode&&G.me&&!G.me.alien&&G.me._brawlUlt){
          e.preventDefault();
          throwBioHeroGrenade(G.me,G.aimX,G.aimY);
          return;
        }
        /* 生化普通人类：按 G 开始蓄力（松开键投出当前栏位投掷物；3/4/5 对应 手雷/燃烧弹/烟雾弹）。
           2027-01-02 蓄力起点提取为 startBioNadeCharge，与开火键（左键/空格/触控）同源；
           空袋提示改 Z 补给包口径（生化 X 实为伤害升级，旧文案误导）。 */
        if(G.bioMode&&G.me&&!G.me.alien&&G.me.alive&&!G.me.downed&&!G.me.detained){
          e.preventDefault();
          startBioNadeCharge();
          return;
        }
        if(G.extMode){
          const _miG=_extImpl();
          if(_miG&&_miG.onAltDown){
            e.preventDefault();
            G._adsHeld=false;if(G.me)G.me._ads=false;
            _miG.onAltDown(_extCtx(),G.me);
            return;
          }
        }
      }
      if(k===' '||e.code==='Space'){e.preventDefault();_wasdShootDown(e.repeat);return;}
      if(k==='c'){e.preventDefault();if(G.inspect)closeBodyCard();else searchBody();return;}
      if(k==='x'){e.preventDefault();toggleDrag();return;}
      if(k==='f'){rescue();return;}
      if(k==='z'){sabotage();return;}
    });
    addWinListener('keyup',e=>{
      if(DEAD||!G)return;
      const k=(e.key||'').toLowerCase();
      if(k==='tab'||e.code==='Tab'){G.tabBoard=false;return;}
      if(!G.me)return;
      if(CONTROL_MODE==='wasd'&&(k==='w'||k==='a'||k==='s'||k==='d')){WASD[k]=false;return;}
      if(k==='e'){
        const wp=G._wPress;if(!wp)return;
        G._wPress=null;
        if(!G.brawlMode||!G.me.alien||!G.me.alive||G.me.downed||G.me.detained)return;
        if(wp.held||G.pipePick)return;
        if(!brawlAlienDash(G.me)&&!G.spectMode&&(G.me._brawlDashCD||0)>0)toast('短期加速冷却中：还需 '+Math.ceil(G.me._brawlDashCD)+' 秒');
        return;
      }
      if(k===' '||e.code==='Space'){_wasdShootUp();return;}
      if(k==='q'){_wasdAttackUp();return;}
      if(k==='g'){
        if(_throwUiBlocked()){ if(G.me)G.me._nadeCharge=null; return; }
        if(G.extMode){
          const _miG=_extImpl();
          if(_miG&&_miG.onAltUp){_miG.onAltUp(_extCtx(),G.me);return;}
        } else if(G.bioMode&&G.me&&!G.me.alien&&!G.me._brawlUlt&&G.me._nadeCharge){
          bioPlayerThrowGrenade(G.me);
        }
      }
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
      if(me.ghost&&me.alien){if(me===G.me&&!G.spectMode)toast(G.bioMode?'僵尸不能执行维修':'内鬼幽灵不能执行维修');return false;}
      if(me.ghost&&!ghostTaskAllowed(me,p)){
        if(me===G.me&&!G.spectMode)toast('幽灵最多维修 '+GHOST_TASK_CAP+' 分的剩余任务');return false;
      }
      /* 记住实际修的任务点：玩家可以乱序修自己的任意剩余任务，
         结算时不能按 tasks[tIdx] 记账（否则会出现“修 C 记 A 完成”） */
      me._taskPt=M.points.indexOf(p);
      me.doing=G.tutorialMode?(me.alien?1.5:Math.min(p.dur,2.5)):(ghost?p.dur*1.6:p.dur);
      me._dur=me.doing; me._doing='task';
      if(ghost){if(me===G.me&&!G.spectMode)toast('幽灵维修「'+p.label+'」 '+me.doing.toFixed(1)+'s');}
      else toast('开始维修「'+p.label+'」 '+me.doing+'s'+
        (miniGameOn()?' · 玩通即完成，中途退出要重做':' · 站桩，移动会打断'));
    }
    function collectInteractions(me){
      /* 设计者模式（2026-11-09）：ghost 那一整块屏蔽不生效（管道 / 圆桌领单 / 补给 /
         电闸 / 监控都要能试），任务点也不再按「本局 4 个」筛 —— 26 个点逐个验收。
         ml 存的是 M.points 的下标，所以这里给的是全下标表，不是点位对象。 */
      const DZ=!!G.designMode;
      /* 热点争夺（control）与爆破模式（demolition）：纯战术枪战，屏蔽故障/补给/电闸/监控/尸体取证/26任务点；爆破模式额外禁用管道 */
      const HOT=(G.extMode==='control'||G.extMode==='demolition');
      const DEMO=(G.extMode==='demolition');
      const out=[],ghost=!me.alive&&!DZ,ml=DZ?M.points.map((p,i)=>i):me.tasks.slice(me.tIdx);
      if((me.stunT||0)>0)return out;
      const fd=HOT?null:nearDmg(me);
      /* 幽灵不参与故障维修（2027-01-02 移除幽灵修故障）：仅存活单位显示维修入口 */
      if(fd&&!ghost)out.push({id:'fix',x:fd.x,y:fd.y,short:'维修故障',
        pill:'['+kUse()+'] 维修故障 '+fd.label+' '+FIX_TIME+'s · 剩余 '+Math.max(0,Math.ceil(fd.left))+'s',
        accent:'rgba(255,107,97,.8)',fg:SKPal.redBright,run:()=>startFix(me,fd)});
      if(!ghost){
        const pipe=DEMO?null:nearPipe(me);
        if(pipe&&(me.alien||DZ||HOT))out.push({id:'pipe',x:pipe.x,y:pipe.y,short:'钻管道',
          pill:'['+kUse()+'] 地道 · 选择出口',accent:'rgba(168,150,255,.75)',fg:SKPal.n100,
          run:()=>openPipePick(pipe)});
        if(nearRoundTable(me)&&(DZ||me.qualPending>0)&&!HOT){
          const q=roundTableClaimSpot();
          out.push({id:'req',x:q.x,y:q.y,short:'领物资申请单',
            pill:'['+kUse()+'] 领取物资申请单 · 待领 '+me.qualPending,
            accent:'rgba(237,187,99,.8)',fg:SKPal.sandBright,run:()=>startClaim(me)});
        }
        const sp=HOT?null:nearSupply(me);
        if(sp){
          const cd=supplyCoolLeft(sp.item);
          out.push({id:'supply-'+sp.item,x:sp.x,y:sp.y,
            short:sp.item==='ammo'?'领子弹':'领医疗包',
            pill:'['+kUse()+'] '+sp.label+(cd>0?' · 冷却中 '+Math.ceil(cd)+'s':(me.qual>0?' · 消耗 1 张申请单':' · 需要物资申请单')),
            accent:sp.item==='ammo'?'rgba(237,187,99,.8)':'rgba(143,168,107,.78)',
            fg:sp.item==='ammo'?SKPal.sandBright:SKPal.greenBright,run:()=>startSupply(me,sp)});
        }
        const br=HOT?null:M.facility.find(f=>f.kind==='breaker'&&Math.hypot(f.x-me.x,f.y-me.y)<BREAKER_USE_R);
        if(br){
          const bd=breakerPullTime();
          out.push({id:'breaker',x:br.x,y:br.y,
            short:G.lightState===2?'合闸':'拉闸',
            pill:'['+kUse()+'] '+(G.lightState===2?'合闸':'拉闸')+' '+bd+'s · '+(G.lightState===2?'当前断电':'当前照明'),
            accent:'rgba(237,187,99,.78)',fg:SKPal.sand,
            run:()=>{me.path=null;me.moving=false;me.doing=bd;me._dur=bd;me._doing='breaker';SND.interact();toast((G.lightState===2?'合闸 ':'拉闸 ')+bd+'s');}});
        }
        const mon=HOT?null:nearMonitor(me);
        if(mon)out.push({id:'cams',x:mon.x,y:mon.y,short:'全船监控',
          pill:'['+kUse()+'] 全船监控'+(G.lightState===2?'（信号中断）':''),
          accent:'rgba(143,134,118,.78)',fg:SKPal.n100,run:()=>openCams()});
      }
      /* 尸体操作收口：查验 / 搜尸取物资 / 收尸 / 报告 / 施救都能从 E 轮盘做（热点模式不走这套，改由 ext 钩子给"搜刮弹药"）；
         非推理 / 非人鬼大战（生化 + 全部扩展模式）由 canInteractCorpse 统一拦截，尸体上不挂任何交互项 */
      const nb=(ghost||HOT||!canInteractCorpse(G))?null:bodyNear(2.2);
      if(nb){
        const bp=bodyPos(nb);
        if(bp&&visibleAt(bp[0],bp[1])){
          /* R20.5：被拖动的尸体不显示搜查入口；且必须在 search 半径小圈内 */
          const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
          if(nb.draggedBy==null&&!nb.alive&&!nb.searched&&Math.hypot(bp[0]-me.x,bp[1]-me.y)<=sr)out.push({id:'search',x:bp[0],y:bp[1],
            short:'搜尸（取证）',pill:'['+kSrc()+'] 搜尸 · 取得伤口与时间线',
            accent:'rgba(237,187,99,.82)',fg:SKPal.n100,run:()=>searchBody()});
          if(nb.draggedBy==null&&nb.alive&&!nb.searched&&Math.hypot(bp[0]-me.x,bp[1]-me.y)<=sr)out.push({id:'search',x:bp[0],y:bp[1],
            short:'查看伤情',pill:'['+kSrc()+'] 检查伤情 · 取得伤口与时间线',
            accent:'rgba(237,187,99,.82)',fg:SKPal.n100,run:()=>searchBody()});
          if(nb.searched)out.push({id:'inspect',x:bp[0],y:bp[1],short:'查看记录',
            pill:'['+kSrc()+'] 查看'+(nb.alive?'伤情':'尸检')+'记录',
            accent:'rgba(143,166,192,.7)',fg:SKPal.n150,run:()=>openBodyCard(nb)});
          if(G.drag===nb.i)out.push({id:'drop',x:bp[0],y:bp[1],short:'放下尸体',
            pill:'['+kDrg()+'] 放下尸体',accent:'rgba(237,187,99,.8)',fg:SKPal.sandBright,run:()=>releaseDrag()});
          else if(nb.draggedBy==null)out.push({id:'drag',x:bp[0],y:bp[1],short:'收尸（拖走）',
            pill:'['+kDrg()+'] 收尸 · 扛起后移动变慢',accent:'rgba(237,187,99,.8)',fg:SKPal.sandBright,
            run:()=>toggleDrag()});
          if(!bodyReported(nb))out.push({id:'report',x:bp[0],y:bp[1],short:'报告尸体',
            pill:'[R] 报告尸体 · 立即开会',accent:'rgba(255,107,97,.75)',fg:SKPal.redBright,
            run:()=>tryReport()});
          if(nb.alive&&nb.downed&&me.medkit>0)out.push({id:'revive',x:bp[0],y:bp[1],short:'施救',
            pill:'[F] 施救 '+SKSanity.STAND.revive+'s · 消耗医疗包',accent:'rgba(143,168,107,.82)',fg:SKPal.greenBright,
            run:()=>rescue()});
        }
      }
      const p=HOT?null:nearPoint(me);
      const mine=p&&ml.indexOf(M.points.indexOf(p))>=0;
      if(mine&&(!ghost||ghostTaskAllowed(me,p))){
        /* 注意：不能叫 out —— 与外层交互数组 out 同名会遮蔽 */
        const isOut=!!(G.roomOut&&G.roomOut[p.room]>0);
        out.push({id:'task',x:p.x,y:p.y,short:p.label,
          pill:isOut?('['+kUse()+'] '+p.label+' · 断电中，无法维修')
                  :('['+kUse()+'] 维修 '+p.label+'  '+p.dur+'s'),
          accent:isOut?'rgba(120,120,120,.7)':'rgba(255,205,60,.7)',
          fg:isOut?SKPal.n300:SKPal.sandBright,
          run:()=>{ if(isOut){ if(me===G.me&&!G.spectMode)toast('该舱室断电：小游戏无法启动'); return; }
            startTask(me,p,ghost); }});
      }
      if(G.extMode){
        const _mi=_extImpl();
        if(_mi&&_mi.collectInteractions)_mi.collectInteractions(_extCtx(),me,out);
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
      if(_ctrlPrepActive())return; /* 开局准备期原地待命，不交互 */
      if(G.wheel||me.doing>0)return;
      if(me.downed||me.detained||(me.stunT||0)>0)return;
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
          if(bot.kind==='secbot')toast(G.secbotDead?'保安机器人：今晚已停摆':(G.secbotUses>=SEC_USES_MAX?'保安机器人：本夜 '+SEC_USES_MAX+' 次擒拿已用完':('保安机器人：在线 · 本夜 '+((G.secbotUses||0))+'/'+SEC_USES_MAX+' · '+SEC_RANGE+' 米半圆内危险行为会被押送拘留 30s')));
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
    function isBotProtected(kind){
      return !!(G&&G.botProtected&&G.botProtected[kind]);
    }
    function notifyBotProtected(kind,actor){
      const bp=botPos(kind);
      if(bp&&G&&G.fx)G.fx.push({type:'shield',x:bp.x,y:bp.y,t:0.55,dur:0.55});
      if(G&&!G.spectMode&&actor===G.me){
        const nm=kind==='secbot'?'保安机器人':'医疗无人机';
        toast(nm+'处于待机保护状态 · 博士临近后激活');
      }
    }
    function sabotageBot(target,tp,actor){
      const a=actor||G.me;
      if(!a||!target||!tp)return false;
      if(isBotProtected(target.kind)){
        notifyBotProtected(target.kind,a);
        return false;
      }
      if(!G.designMode&&a.sabUsed)return false;
      if(!G.designMode)a.sabUsed=true;
      if(a===G.me&&!G.spectMode)G.sabTarget=null;
      if(target.kind==='secbot'){G.secbotDead=true;G.botHp.secbot=0;}
      else{G.medbotDead=true;G.medbotLeft=0;G.botHp.medbot=0;}
      const rid=roomIdAt(tp.x,tp.y);
      /* 停摆机器人不再触发对应舱室停电（2026-12-16 用户裁定） */
      logEvent('bot_down',{actor:a.i,bot:target.kind,method:'sabotage',
        room:rid,x:+tp.x.toFixed(1),y:+tp.y.toFixed(1)});
      G.fx.push({type:'spark',x:tp.x,y:tp.y,t:1.4,dur:1.4});
      hear(tp.x,tp.y,'power',0.9);
      SND.sabotage();
      witnessAlienAction(a,a.x,a.y,6,'bot');
      aiHear('robot_down',a.x,a.y,18,{actor:a});
      envNotice('robot',tp.x,tp.y,0.5);
      return true;
    }
    function sabotage(){
      const me=G.me;
      if(_ctrlPrepActive())return; /* 开局准备期不可破坏 */
      if(G&&(G.extMode==='control'||G.extMode==='demolition')){ toast('纯战术对抗模式无破坏技能'); return; }
      /* 异形幽灵与 AI 配置平等（红线 15）：全局限发动一次幽灵破坏，直接选舱室损毁设备 */
      if(!me.alive){
        if(!me.ghost||!me.alien){ toast('幽灵无法破坏'); return; }
        if(G.alienGhostSabUsed){ toast('幽灵破坏本局已用尽（全局仅一次）'); return; }
        if(G.sabPick)return;
        openSabPick();
        return;
      }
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
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(_ctrlPrepActive())return; /* 开局准备期不可施救 */
      if(G.bioMode){toast('生化模式人类没有医疗包');return;}
      if(!canInteractCorpse(G))return; /* 生化 / 扩展模式禁止伤者施救交互 */
      if(!me.alive||me.detained||(me.stunT||0)>0||me.doing>0)return;
      /* 濒死自救（2026-12-16）：拥有医疗包且未被拖拽时，按施救键 F 触发 12 秒自救（成功后瘫痪 6 秒） */
      if(me.downed){
        if(G.brawlMode){toast('人类守卫核心中倒地等待复活或队友施救');return;}
        if(me.medkit<1){toast('没有医疗包');return;}
        if(me.draggedBy!=null){toast('正在被拖拽 · 无法自救');return;}
        me.path=null;me.moving=false;
        const dur=SKSanity.STAND.selfRevive;
        me.doing=dur; me._dur=dur; me._doing='selfRevive'; me._rv=me;
        toast('自救中 '+dur+'s · 被拖拽会中断');
        return;
      }
      if(me.medkit<1){toast('没有医疗包');return;}
      let best=null,bd=1.8;
      for(const a of G.agents) if(a.downed&&a.alive&&(!G.brawlMode||!a.alien)){
        const d=Math.hypot(a.x-me.x,a.y-me.y); if(d<bd){bd=d;best=a;}}
      if(!best){toast('附近没有濒死者');return;}
      /* 被拖拽期间救不活（2026-11-20 用户裁定）：以前这里会 releaseDragBy 把拖拽
         挣脱再强行施救，等于玩家有特权、AI 没有（AI 侧一直拒绝起手）。改成同一条：拒绝。 */
      if(best.draggedBy!=null){toast('伤者正在被拖走 · 施救无效');return;}
      me.path=null;me.moving=false;
      const revDur=G.brawlMode?((SKSanity.BRAWL&&SKSanity.BRAWL.reviveSec)||1.6):SKSanity.STAND.revive;
      me.doing=revDur; me._dur=revDur; me._doing='revive'; me._rv=best;
      toast('施救中 '+revDur+'s');
    }
    function applyBrawlKnifeHit(killer,v,vang){
      if(!v||!v.alive||v.downed)return false;
      if(!G.spectMode&&v===G.me&&G.dev){
        G.fx.push({type:'shield',x:v.x,y:v.y,t:0.5,dur:0.5});
        toast('DEV 无敌：这一记飞刀没有生效');
        return false;
      }
      /* 全模式统一复活保护 */
      if((v._extInvulnT||0)>0){
        G.fx.push({type:'shield',x:v.x,y:v.y,t:0.5,dur:0.5});
        if(!G.spectMode&&v===G.me)toast('无敌保护中，免疫本次飞刀！');
        return false;
      }
      if((v._brawlInvulnT||0)>0){
        G.fx.push({type:'shield',x:v.x,y:v.y,t:0.5,dur:0.5});
        if(!G.spectMode&&v===G.me)toast('无敌中，免疫本次飞刀！');
        return false;
      }
      const brwHpMax=v._brawlHpMax||((SKSanity.BRAWL&&SKSanity.BRAWL.hpBase)||100);
      const brwTDmg=(SKSanity.BRAWL&&SKSanity.BRAWL.knifeDmg)||100;
      let brwTDmgEff=brwTDmg;
      if((v._armorHp|0)>0&&global.SKWeaponEcon&&typeof SKWeaponEcon.absorbArmor==='function'){
        const _armTK=SKWeaponEcon.absorbArmor(v,brwTDmgEff);
        if(_armTK&&_armTK.absorbed>0){
          brwTDmgEff=_armTK.remain;
          triggerHitFeedback(v,vang,{shield:true,text:'护甲 -'+_armTK.absorbed,knockDist:0.08,knockDur:0.08});
          if(!G.spectMode&&v===G.me)toast('护甲板吸收 -'+_armTK.absorbed+'（剩余护甲 '+(v._armorHp|0)+'）');
          if(brwTDmgEff<=0)return false;
        }
      }
      const tRes=SKSanity.hpDamage(v._brawlHp==null?brwHpMax:v._brawlHp,brwTDmgEff,brwHpMax);
      v._brawlHp=tRes.hp;
      if(!tRes.dead){
        v._brawlInvulnT=1.0;
        addStat(killer,scoreDmgFor(killer,v,tRes.dealt),'dmg',tRes.dealt);
        G.fx.push({type:'blood',x:v.x,y:v.y,t:0.7,dur:0.7,ang:vang});
        triggerHitFeedback(v,vang,{dmg:tRes.dealt,knockDist:0.42,knockDur:0.16});
        if(!G.spectMode&&v===G.me)toast('被飞刀击中 -'+tRes.dealt+'！剩余血量 '+v._brawlHp+'/'+brwHpMax+'（1s 短暂无敌）');
        bioZombieHitHeal(killer);
        return false;
      }
      if(G.bioMode){ bioInfectVictim(killer,v,vang); bioZombieHitHeal(killer); return true; }
      {
        const SC=SKSanity.SCORE||{};
        const dPts=scoreDmgFor(killer,v,tRes.dealt);
        addStat(killer,dPts+(v.alien?(SC.killAlien||6):(SC.killHuman||10)),'dmg',tRes.dealt);
        addStat(killer,0,'k',1);
        addStat(v,0,'d',1);
      }
      setAct(v,'hurt',0.6,{ang:vang});
      G.fx.push({type:'slash',x:v.x,y:v.y,t:0.5,dur:0.5,ang:vang,by:killer?killer.i:null});
      G.fx.push({type:'blood',x:v.x,y:v.y,t:0.9,dur:0.9,ang:vang});
      v.downed=true;v.downAt=G.t;v.downSeq=(v.downSeq||0)+1;
      v.path=null;v.doing=0;v._doing=null;v._fix=null;v._rv=null;v._sv=null;v._taskPt=null;
      v.downX=v.x;v.downY=v.y;v.killedBy=killer?killer.i:null;
      v.woundCause='knife';v.downRoom=roomIdAt(v.x,v.y);v.searched=false;
      triggerHitFeedback(v,vang,{lethal:true,dmg:tRes.dealt});
      if(playerAudibleAt(v.x,v.y,SKSanity.SOUND.knifeR,true))SND.knife(SND.volAt(v.x,v.y,0.9));
      if(!G.spectMode&&v===G.me)toast('你被飞刀击倒！');
      else if(!G.spectMode&&killer===G.me){
        pushCombatFeedback('kill','飞刀击倒 '+v.name);
        toast('飞刀命中 '+v.name+'！');
      }
      pushKillFeed(killer,v,'throw');
      return true;
    }
    function throwKnife(thrower,ang){
      if(!G||!G.brawlMode||!thrower||!thrower.alien||!thrower.alive||thrower.downed)return false;
      if((thrower._brawlThrowCD||0)>0)return false;
      const spd=(SKSanity.BRAWL&&SKSanity.BRAWL.knifeThrowSpeed)||12;
      const evolved=_brawlAlienEvolved(thrower);
      const BIOB=G.bioMode?(SKSanity.BIO||{}):null;
      const bioBaseSpd=(BIOB&&BIOB.zombieKnifeBaseSpeed)||16;
      const bioSpd=(BIOB&&(thrower._brawlEvo|0)>=((BIOB.zombieEvoNeed1)||2))?((BIOB.zombieEvo1KnifeSpeed)||20):bioBaseSpd;
      const finalSpd=G.bioMode?bioSpd:spd;
      const cd=G.bioMode
        ?(((thrower._brawlEvo|0)>=((BIOB.zombieEvoNeed2)||5))?((BIOB.zombieEvo2KnifeThrowCD)!=null?(BIOB.zombieEvo2KnifeThrowCD):5):(((SKSanity.BRAWL&&SKSanity.BRAWL.knifeThrowCD)||10)))
        :(evolved?0:((SKSanity.BRAWL&&SKSanity.BRAWL.knifeThrowCD)||10));
      thrower._brawlThrowCD=cd;
      G.thrownKnives=G.thrownKnives||[];
      G.thrownKnives.push({sx:thrower.x,sy:thrower.y,x:thrower.x,y:thrower.y,vx:Math.cos(ang)*finalSpd,vy:Math.sin(ang)*finalSpd,ang,spin:Math.random()*Math.PI*2,owner:thrower.i,t:4.5});
      G.fx.push({type:'slash',x:thrower.x,y:thrower.y,t:0.35,dur:0.35,ang,by:thrower.i});
      setAct(thrower,'stab',0.34,{ang,lunge:0.35});
      if(playerAudibleAt(thrower.x,thrower.y,SKSanity.SOUND.knifeR,true))SND.knife(SND.volAt(thrower.x,thrower.y,0.9));
      if(!G.spectMode&&thrower===G.me)toast('掷出飞刀！（'+finalSpd+' 米/秒 · '+(cd>0?('冷却 '+cd+'s'):'已进化·无冷却')+'）');
      return true;
    }
    function attack(){
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(_ctrlPrepActive())return; /* 开局准备期不可攻击 */
      if(!me.alive){toast('幽灵无法攻击');return;}
      if(me.downed||me.detained||(me.stunT||0)>0)return;
      if(!me.alien){
        if(G.extMode==='control'||G.extMode==='demolition'){toast('纯战术枪战模式没有刀：按 '+kSht()+' 开枪');return;}
        if(G.extMode==='escort'){toast('护送模式没有出刀：按 '+kSht()+' 用枪械射击');return;}
        const _nk = G.extMode==='escape' ? '幸存者' : (G.extMode==='extract' ? '搜刮者' : (G.extMode==='br' ? '乱斗者' : (G.extMode==='boss' ? '围剿队员' : '人类')));
        toast(_nk+'没有刀：按 '+kSht()+' 开枪');return;
      }
      if(G.extMode==='control'||G.extMode==='demolition'){toast('纯战术枪战模式没有刀：按 '+kSht()+' 开枪');return;}
      if(G.extMode==='escort'){toast('护送模式没有出刀：按 '+kSht()+' 用主武器/副武器射击，或按 3 切出手雷投掷');return;}
      /* 开夜封锁已移除（2026-11-05 用户裁定）：原来 5 秒内不许出刀，
         现在 KNIFE.lockAtStart = 0，夜晚第一秒即可动手。
         判定仍留在**输入层**（玩家按键 / AI 决策），将来若要恢复宽限期
         只改 SKSanity.KNIFE.lockAtStart 一处即可。 */
      const lockLeft=knifeLockLeft();
      if(lockLeft>0){toast('开局封锁：还要 '+lockLeft.toFixed(1)+' 秒才能出刀');return;}
      stab();
    }
    /* 异形出刀判定：前方 1.5 米半径半圆（±90° + LOS），可选传入假想朝向 aimAng；
       贴身重叠（≤0.45 米且无遮挡）免除朝向边界误差，避免贴脸挥空 */
    function inKnifeArc(attacker,tx,ty,rad,aimAng){
      if(!attacker)return false;
      const r=rad||SKSanity.REACH.knife||1.5;
      const d=Math.hypot(tx-attacker.x,ty-attacker.y);
      if(d>r+1e-4)return false;
      if(!losNow(attacker.x,attacker.y,tx,ty))return false;
      if(d<=0.45)return true;
      const ang=Math.atan2(ty-attacker.y,tx-attacker.x);
      const base=(aimAng!=null)?aimAng:shotAimAng(attacker);
      let dd=Math.abs(ang-base);
      if(dd>Math.PI)dd=2*Math.PI-dd;
      return dd<=Math.PI/2+1e-4;
    }
    function stab(){
      const me=G.me;
      if(G.brawlMode&&me.alien&&(me._brawlSwingCD||0)>0){
        if(!G.spectMode)toast('出刀冷却中：还需 '+Math.max(0.1,me._brawlSwingCD).toFixed(1)+' 秒');
        return;
      }
      if(me.knife<1){toast(me.knifeCD>0?('利刃冷却中：还需 '+Math.ceil(me.knifeCD)+' 秒'):'利刃暂不可用');return;}
      let best=null,bd=1e9,botKind=null;
      for(const a of G.agents){
        if(a===me||!a.alive||a.downed)continue;
        if(G.brawlMode&&a.alien===me.alien)continue;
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
      if(!best&&!botKind){toast('前方半圆内没有目标（'+SKSanity.REACH.knife+' 米、无遮挡）');return;}
      if(botKind){
        if(botKind==='secbot'&&secbotWouldSee(me.x,me.y)&&!G.secCatch){
          knifeBot(me,botKind);
          return;
        }
        const ok=knifeBot(me,botKind);
        if(!ok){
          if(!isBotProtected(botKind)){
            toast('这一刀没有砍到机器人');
          }
          return;
        }
        return;
      }
      const hits=knife(me,best);
      if(hits.length)toast('出刀：'+hits.map(x=>x.name).join('、')+' 濒死');
    }
    /* 开枪的公共结算：玩家与 AI 共用一套射程 / 遮挡 / 声纹 / 目击逻辑，
       AI 开枪同样要留下 pendingCrime，保安机器人才能按规则抓人 */
    function _segCrossRaw(ax,ay,bx,by,cx,cy,dx,dy){
      const r1=bx-ax,r2=by-ay,s1=dx-cx,s2=dy-cy,den=r1*s2-r2*s1;
      if(Math.abs(den)<1e-9)return false;
      const t=((cx-ax)*s2-(cy-ay)*s1)/den,u=((cx-ax)*r2-(cy-ay)*r1)/den;
      return t>=-1e-6&&t<=1+1e-6&&u>=-1e-6&&u<=1+1e-6;
    }
    /* 子弹单帧跨房：只允许穿过开启状态的门或地图声明的开放共享门洞 */
    function _bulletCrossRoomAllowed(ox,oy,nx,ny,r0,r1){
      const ds=(G&&G.doors)||[];
      for(let i=0;i<ds.length;i++){
        const d=ds[i]; if(!d)continue;
        if((d.open||0)<=0.35)continue;
        const x1=d.x1!=null?d.x1:d.x-(d.w||2)/2, y1=d.y1!=null?d.y1:d.y, x2=d.x2!=null?d.x2:d.x+(d.w||2)/2, y2=d.y2!=null?d.y2:d.y;
        if(_segCrossRaw(ox,oy,nx,ny,x1,y1,x2,y2))return true;
      }
      const sd=(M&&M.sharedDoors)||[];
      for(let i=0;i<sd.length;i++){
        const d=sd[i]; if(!d)continue;
        if(d.a&&d.b&&!((d.a===r0.id&&d.b===r1.id)||(d.a===r1.id&&d.b===r0.id)))continue;
        const ang=(typeof d.angle==='number'&&isFinite(d.angle))?d.angle:(d.horiz?0:Math.PI/2);
        const hw=(d.w||4.2)*0.5, ux=Math.cos(ang)*hw, uy=Math.sin(ang)*hw;
        if(_segCrossRaw(ox,oy,nx,ny,d.x-ux,d.y-uy,d.x+ux,d.y+uy))return true;
      }
      return false;
    }
    function tickBullets(dt){
      if(!G||!G.bullets||!G.bullets.length)return;
      const me=G.me;
      for(let i=G.bullets.length-1;i>=0;i--){
        const bl=G.bullets[i];
        bl.t-=dt;
        const ox=bl.x, oy=bl.y;
        const nx=ox+bl.vx*dt, ny=oy+bl.vy*dt;
        const stepDist=Math.hypot(nx-ox,ny-oy);
        bl.traveled=(bl.traveled||0)+stepDist;
        /* V4.4+ 凝墙/绊雷：子弹优先与战术道具求交（凝墙挡弹可破拆；绊雷 1–2 发拆除），命中即消耗子弹 */
        if(global.SKGadgets&&(G._gadgetState||G.gadgetState)){
          const _gh=SKGadgets.bulletHit(G,ox,oy,nx,ny,{dmg:bl.dmg||18});
          if(_gh){emitWallImpact(ox,oy,nx,ny,bl.ang);G.bullets.splice(i,1);continue;}
        }
        const overDist=bl.maxDist>0&&bl.traveled>=bl.maxDist;
        let hitWall=!losBulletNow(ox,oy,nx,ny)||(!roomAt(nx,ny)&&!inCorr(nx,ny));
        /* 单帧跨房硬门禁：同帧从房间 A 跨入房间 B 必须穿过开启的共享门洞，否则按撞墙处理 */
        if(!hitWall){
          const _r0=roomAt(ox,oy), _r1=roomAt(nx,ny);
          if(_r0&&_r1&&_r0.id!==_r1.id&&!_bulletCrossRoomAllowed(ox,oy,nx,ny,_r0,_r1)) hitWall=true;
        }
        if(bl.t<=0||overDist||hitWall){
          if(hitWall)emitWallImpact(ox,oy,nx,ny,bl.ang);
          G.bullets.splice(i,1);
          continue;
        }
        bl.x=nx;bl.y=ny;
        const owner=G.agents[bl.owner];
        if(G.extMode){
          const _miB=_extImpl();
          if(_miB&&_miB.onBulletHit&&_miB.onBulletHit(_extCtx(),bl,owner,ox,oy,nx,ny)){
            G.bullets.splice(i,1);
            continue;
          }
        }
        if(!owner)continue;
        let hit=false;
        for(const tg of G.agents){
          if(tg===owner||!tg.alive||tg.downed)continue;
          if((G.brawlMode||(G.extMode&&!G.ffaMode))&&tg.alien===owner.alien)continue;
          const hitD=d2seg(tg.x,tg.y,ox,oy,nx,ny);
          const baseHitR=0.55;
          if(hitD<=baseHitR){
            /* 命中前强制弹道墙体校验：目标与当前弹道起点之间不得隔墙/隔门 */
            if(!losBulletNow(ox,oy,tg.x,tg.y)){ continue; }
            /* 检查是否有 low/knee 掩体夹在子弹来向与目标之间且距目标 <= 0.85 米 */
            let covHit=null;
            if(M&&M.cover&&M.cover.length){
              const sL=Math.hypot(nx-ox,ny-oy);
              const dirX=sL>1e-6?(nx-ox)/sL:Math.cos(bl.ang||0);
              const dirY=sL>1e-6?(ny-oy)/sL:Math.sin(bl.ang||0);
              const inX=-dirX, inY=-dirY;
              const fx=bl.fromX!=null?bl.fromX:owner.x, fy=bl.fromY!=null?bl.fromY:owner.y;
              const originAlong=(fx-tg.x)*inX+(fy-tg.y)*inY;
              for(let ci=0;ci<M.cover.length;ci++){
                const c=M.cover[ci];
                if(!c||!(c.w>0)||!(c.h>0))continue;
                const meta=_coverMetaOf(c.kind);
                const cTier=(c.tier==='low'||c.tier==='knee'||c.tier==='high'||c.tier==='glass')?c.tier:(meta&&meta.tier);
                if(cTier!=='low'&&cTier!=='knee')continue;
                const mul=(meta&&meta.tier===cTier&&meta.hitRMul>0&&meta.hitRMul<1)?meta.hitRMul:(cTier==='low'?0.65:0.85);
                if(!(mul>0&&mul<1))continue;
                /* 先用外接矩形快速剔除，再对 polyCover 求精确最近边界点，避免斜向/弧形空地误触减伤 */
                let cx=Math.max(c.x,Math.min(c.x+c.w,tg.x));
                let cy=Math.max(c.y,Math.min(c.y+c.h,tg.y));
                let dx=cx-tg.x, dy=cy-tg.y;
                if(dx*dx+dy*dy>0.7225)continue;
                if(Array.isArray(c.poly)&&c.poly.length>=3){
                  let bestD2=1e9, bcx=cx, bcy=cy;
                  const poly=c.poly;
                  for(let pi=0,pj=poly.length-1;pi<poly.length;pj=pi++){
                    const ax=poly[pj][0], ay=poly[pj][1], ex=poly[pi][0]-ax, ey=poly[pi][1]-ay;
                    const l2=ex*ex+ey*ey;
                    const t=l2>1e-8?Math.max(0,Math.min(1,((tg.x-ax)*ex+(tg.y-ay)*ey)/l2)):0;
                    const qx=ax+t*ex, qy=ay+t*ey;
                    const d2=(qx-tg.x)*(qx-tg.x)+(qy-tg.y)*(qy-tg.y);
                    if(d2<bestD2){bestD2=d2;bcx=qx;bcy=qy;}
                  }
                  cx=bcx; cy=bcy; dx=cx-tg.x; dy=cy-tg.y;
                }
                const distToCov=Math.hypot(dx,dy);
                if(distToCov>0.85)continue;
                const cosAng=distToCov>1e-4?((dx*inX+dy*inY)/distToCov):1;
                if(cosAng<=0.35)continue;
                /* 紧贴低掩体向外开火 / 射手在掩体同侧时不触发遮挡缩减 */
                if(originAlong<=distToCov+0.05)continue;
                if(!covHit||mul<covHit.mul){
                  covHit={mul:mul,hx:cx,hy:cy,mat:(meta&&meta.material)||'steel'};
                }
              }
            }
            const effHitR=covHit?(baseHitR*covHit.mul):baseHitR;
            if(hitD>effHitR){
              /* 擦边弹落在 (effHitR, baseHitR] 区间：命中掩体模型并触发材质火花，子弹终止不伤人 */
              if(covHit)emitWallImpact(ox,oy,covHit.hx,covHit.hy,bl.ang);
              hit=true;break;
            }
            let isHead=false;
            if(!G.spectMode&&owner===G.me){
              if(hitD<=0.20){
                if(bl.isAds||bl.rawAng==null){
                  isHead=true;
                }else{
                  const rx=tg.x-(bl.fromX!=null?bl.fromX:owner.x);
                  const ry=tg.y-(bl.fromY!=null?bl.fromY:owner.y);
                  const perp=Math.abs(rx*Math.sin(bl.rawAng)-ry*Math.cos(bl.rawAng));
                  const fwd=rx*Math.cos(bl.rawAng)+ry*Math.sin(bl.rawAng);
                  isHead=(fwd>0&&perp<=0.42);
                }
              }
            }else{
              isHead=(hitD<=0.14)&&!bl.noHead;
            }
            if(bl.noHead)isHead=false;
            bl._headshot=isHead;
            applyBrawlBulletHit(owner,tg,bl.ang,bl.isBurst,bl);
            hit=true;break;
          }
        }
        if(hit){G.bullets.splice(i,1);continue;}
        /* 借鉴 Duckov Projectile.UpdateFlyThroughSound：敌弹从玩家身侧 ≤1.45 米高速掠过时触发擦弹反馈 */
        if(!G.spectMode&&me&&me.alive&&!me.downed&&!bl.flyByPlayed&&owner!==me){
          const hostile=!(G.brawlMode||(G.extMode&&!G.ffaMode))||(owner.alien!==me.alien);
          if(hostile&&d2seg(me.x,me.y,ox,oy,nx,ny)<=1.45){
            bl.flyByPlayed=true;
            G.fx.push({type:'flyby',x:me.x+(nx-me.x)*0.45,y:me.y+(ny-me.y)*0.45,ang:bl.ang,t:0.18,dur:0.18});
            if(SND&&SND.whoosh)SND.whoosh(0.18);
          }
        }
        /* 战术模式（如护送博士医疗间/军械库）：伏击方子弹可命中存活中的医疗/保安机器人 */
        if(G.extMode&&owner.alien&&G.bots){
          let hitBot=false;
          if(!G.medbotDead&&G.bots.medbot){
            const mb=G.bots.medbot;
            if(d2seg(mb.x,mb.y,ox,oy,nx,ny)<=0.65){
              damageBot('medbot',owner,'shot');
              hitBot=true;
            }
          }
          if(!hitBot&&!G.secbotDead&&G.bots.secbot){
            const sb=G.bots.secbot;
            if(d2seg(sb.x,sb.y,ox,oy,nx,ny)<=0.65){
              damageBot('secbot',owner,'shot');
              hitBot=true;
            }
          }
          if(hitBot)G.bullets.splice(i,1);
        }
      }
    }
    function applyBrawlBulletHit(shooter,tg,tang,isBurst,bulletObj){
      if(!shooter||!tg||!tg.alive||tg.downed)return false;
      if(!G.spectMode&&tg===G.me&&G.dev){
        G.fx.push({type:'shield',x:tg.x,y:tg.y,t:0.5,dur:0.5});
        toast(isBurst?'DEV 无敌：免疫扫射':'DEV 无敌：这一枪没有生效');
        return false;
      }
      const BRW=SKSanity.BRAWL||{};
      const evoNeedT1=BRW.humanEvoNeedT1||5, evoNeedT2=BRW.humanEvoNeedT2||8;
      const t2Regen=(BRW.humanT2BulletRegenSec!=null)?BRW.humanT2BulletRegenSec:1.5;
      const _extTel0 = G.modeState && G.modeState.tel;
      const _extBulletTeam = shooter.alien ? 'alien' : 'human';
      const _extBulletVictim = tg._isVip ? 'vip' : (tg.alien ? 'alien' : 'human');
      if(G.brawlMode&&tg.alien&&(tg._brawlShield|0)>0){
        tg._brawlShield=(tg._brawlShield|0)-1;
        addStat(shooter,(SKSanity.SCORE&&SKSanity.SCORE.dmg)||2,'dmg',1);
        G.fx.push({type:'shield',x:tg.x,y:tg.y,t:0.7,dur:0.7});
        triggerHitFeedback(tg,tang,{shield:true,text:'护盾抵挡',knockDist:0.18,knockDur:0.11});
        if(!G.spectMode&&tg===G.me)toast('护盾抵挡了一次枪击！（剩余护盾 '+tg._brawlShield+' 层）');
        else if(!G.spectMode&&shooter===G.me)toast(tg.name+' 的护盾抵挡了你的子弹！');
        return true;
      }
      /* 全模式统一复活保护：任何模式只要 _extInvulnT > 0 即免疫子弹伤害 */
      if((tg._extInvulnT||0)>0){
        G.fx.push({type:'shield',x:tg.x,y:tg.y,t:0.5,dur:0.5});
        if(G.extMode&&_extTel0 && _extTel0.bullet){ _extTel0.bullet.blocked[_extBulletTeam]++; _extTel0.bullet.blockedOn[_extBulletVictim]++; }
        if(!G.spectMode&&shooter===G.me)toast((tg._isVip?'博士':tg.name)+' 处于无敌保护中！');
        return false;
      }
      if(G.extMode&&(tg._extShield|0)>0){
        tg._extShield=(tg._extShield|0)-1;
        addStat(shooter,(SKSanity.SCORE&&SKSanity.SCORE.dmg)||2,'dmg',1);
        G.fx.push({type:'shield',x:tg.x,y:tg.y,t:0.7,dur:0.7});
        if(_extTel0 && _extTel0.bullet){ _extTel0.bullet.blocked[_extBulletTeam]++; _extTel0.bullet.blockedOn[_extBulletVictim]++; }
        triggerHitFeedback(tg,tang,{shield:true,text:'突袭护盾抵挡',knockDist:0.18,knockDur:0.11});
        if(!G.spectMode&&tg===G.me)toast('突袭护盾抵挡了一次枪击！');
        else if(!G.spectMode&&shooter===G.me)toast(tg.name+' 的突袭护盾抵挡了你的子弹！');
        return true;
      }
      let _shotDealt=0;
      let _shotDmgScored=false;
      const _isHead=!!(bulletObj&&bulletObj._headshot)&&!(bulletObj&&bulletObj.noHead);
      if(G.extMode&&tg._extHp!=null){
        const extCfg=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT[G.extMode])||{};
        const exEscCfg=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort)||{};
        const vipShotDmg=(exEscCfg.vipBulletDmg!=null)?exEscCfg.vipBulletDmg:50;
        if(tg.alien!==shooter.alien) notifyExtHit(tg,shooter,'bullet',tang);
        let bDmg=(bulletObj&&bulletObj.dmg!=null)
          ? bulletObj.dmg
          : ((tg._isVip&&shooter.alien)?vipShotDmg:(extCfg.bulletDmg!=null?extCfg.bulletDmg:34));
        let _falloffBand='full';
        if(bulletObj&&bulletObj.halfDmgDist>0&&global.SKWeaponEcon&&SKWeaponEcon.evalDamageFalloff){
          const _fo=SKWeaponEcon.evalDamageFalloff(bDmg,bulletObj.traveled||0,bulletObj.halfDmgDist,bulletObj.maxDist||0,bulletObj.minDmgRatio,bulletObj.falloffBands);
          bDmg=_fo.dmg;
          _falloffBand=_fo.band;
        }
        if(_isHead)bDmg=Math.max(1,Math.round(bDmg*2.0));
        /* V4.9 护送模式：博士对轻机枪（lmg）子弹有 50% 减伤（最终伤害 ×0.50，四舍五入最低 1；先于护盾吸收生效） */
        if(tg._isVip&&G.extMode==='escort'&&bulletObj&&bulletObj.weaponId==='lmg'){
          const _lmgMul=(exEscCfg.vipLmgDamageTakenMul!=null)?exEscCfg.vipLmgDamageTakenMul:0.50;
          bDmg=Math.max(1,Math.round(bDmg*_lmgMul));
        }
        /* 护送模式护盾优先级（2026-12-31）：200 治疗护盾优先于跨档护盾——两者同时存在时先打治疗护盾（破盾即停治），
           治疗护盾不在或已被打空后才轮到跨档护盾吸收，最后才扣本体血量 */
        if(tg._isVip&&G.extMode==='escort'){
          const _escSh=_extImpl();
          if(_escSh&&typeof _escSh.absorbMedShield==='function'){
            const _abs=_escSh.absorbMedShield(G,bDmg,{source:'bullet',attacker:shooter,headshot:_isHead,x:tg.x,y:tg.y});
            if(_abs&&_abs.absorbed>0){
              noteDmgAbsorbed(shooter,tg,_abs.absorbed);
              const _shMax=exEscCfg.medHealShieldHp!=null?exEscCfg.medHealShieldHp:200;
              triggerHitFeedback(tg,tang,{shield:true,text:'护盾 -'+_abs.absorbed,knockDist:0.08,knockDur:0.08});
              if(!G.spectMode&&shooter===G.me){
                G._hitMarkerT=0.20;
                G._hitMarkerFalloff=(_falloffBand!=='full');
                G._hitMarkerHead=false;
                pushCombatFeedback('hit','护盾吸收 -'+_abs.absorbed+'（博士护盾 '+Math.max(0,_abs.hp|0)+'/'+_shMax+'）',SKPal.n150);
                toast('博士治疗护盾吸收 -'+_abs.absorbed+'（剩余 '+Math.max(0,_abs.hp|0)+'/'+_shMax+'）');
              }
              return true;
            }
          }
        }
        /* 护送模式跨档护盾（1000 点 / 20s 均匀衰减，替代旧 2s 无敌）：在治疗护盾之后吸收子弹伤害，溢出继续结算本体 */
        if(tg._isVip&&G.extMode==='escort'&&(tg._vipTierShieldHp||0)>0){
          const _escTS=_extImpl();
          if(_escTS&&typeof _escTS.absorbVipTierShield==='function'){
            const _tsR=_escTS.absorbVipTierShield(G,tg,bDmg,{source:'bullet',attacker:shooter,headshot:_isHead,x:tg.x,y:tg.y});
            if(_tsR&&_tsR.absorbed>0){
              noteDmgAbsorbed(shooter,tg,_tsR.absorbed);
              bDmg=Math.max(0,_tsR.remain||0);
              triggerHitFeedback(tg,tang,{shield:true,text:'跨档护盾 -'+_tsR.absorbed,knockDist:0.08,knockDur:0.08});
              if(!G.spectMode&&shooter===G.me){
                G._hitMarkerT=0.20;
                G._hitMarkerFalloff=false;
                G._hitMarkerHead=false;
                const _tsMax=Math.round(tg._vipTierShieldMax||exEscCfg.vipTierCrossShieldHp||1000);
                pushCombatFeedback('hit','跨档护盾吸收 -'+_tsR.absorbed+'（博士护盾 '+Math.ceil(_tsR.hp)+'/'+_tsMax+'）',SKPal.n150);
                toast('博士跨档护盾吸收 -'+_tsR.absorbed+'（剩余 '+Math.ceil(_tsR.hp)+'/'+_tsMax+'）');
              }
              if(bDmg<=0)return true;
            }
          }
        }
        /* V4.8 护甲板：不可回复额外护盾优先吸收，溢出伤害再结算本体血量 */
        if((tg._armorHp|0)>0&&!tg._isVip&&global.SKWeaponEcon&&typeof SKWeaponEcon.absorbArmor==='function'){
          const _armB=SKWeaponEcon.absorbArmor(tg,bDmg);
          if(_armB&&_armB.absorbed>0){
            bDmg=_armB.remain;
            triggerHitFeedback(tg,tang,{shield:true,text:'护甲 -'+_armB.absorbed,knockDist:0.08,knockDur:0.08});
            if(!G.spectMode&&shooter===G.me){
              G._hitMarkerT=0.18;
              pushCombatFeedback('hit','护甲吸收 -'+_armB.absorbed+'（剩余护甲 '+(tg._armorHp|0)+'）',SKPal.n250);
              toast('命中护甲 -'+_armB.absorbed+'（剩余护甲 '+(tg._armorHp|0)+'）');
            }else if(!G.spectMode&&tg===G.me){
              toast('护甲板吸收 -'+_armB.absorbed+'（剩余护甲 '+(tg._armorHp|0)+'）');
            }
            if(bDmg<=0)return true;
          }
        }
        const hpMaxS=tg._extHpMax||100;
        const sRes=SKSanity.hpDamage(tg._extHp,bDmg,hpMaxS);
        tg._extHp=sRes.hp;
        _shotDealt=sRes.dealt;
        _shotDmgScored=true;
        /* 护送模式博士受击叠加减速：仅本体实际扣血触发（被 200 治疗护盾完全吸收时不触发） */
        if(tg._isVip&&G.extMode==='escort'&&sRes.dealt>0){
          const _escV=_extImpl();
          if(_escV&&typeof _escV.noteVipHitSlow==='function')_escV.noteVipHitSlow(G,tg);
          /* V4.3.3 分阶段血量：扣血后同步档位（跨档 → ADS 冷却清零 + 2s 无敌 + 特效；直接致死不触发） */
          if(_escV&&typeof _escV.syncVipTier==='function')_escV.syncVipTier(G,tg,{fromDamage:true});
        }
        if(!G.spectMode&&shooter===G.me){
          G._hitMarkerT=_isHead?0.30:0.22;
          G._hitMarkerFalloff=(_falloffBand!=='full');
          G._hitMarkerHead=_isHead;
          if(sRes.dead)G._killMarkerT=0.45;
        }
        if(_extTel0 && _extTel0.bullet){
          const _tb=_extTel0.bullet;
          if(shooter._isVip){
            if(_extTel0.vip){ _extTel0.vip.burstHits=(_extTel0.vip.burstHits||0)+1; _extTel0.vip.burstDmg=(_extTel0.vip.burstDmg||0)+sRes.dealt; if(sRes.dead)_extTel0.vip.burstKills=(_extTel0.vip.burstKills||0)+1; }
          }else{
            _tb.hits[_extBulletTeam]++; _tb.dmg[_extBulletTeam]+=sRes.dealt;
            if(sRes.dead)_tb.kills[_extBulletTeam]++;
          }
          _tb.hitsOn[_extBulletVictim]++; _tb.dmgOn[_extBulletVictim]+=sRes.dealt;
          if(sRes.dead)_tb.killsOn[_extBulletVictim]++;
        }
        noteDmgDealt(shooter,tg,sRes.dealt);
        const _ptsS=scoreDmgFor(shooter,tg,sRes.dealt);
        addStat(shooter,_ptsS,'dmg',sRes.dealt);
        recordAssistDmg(shooter,tg);
        G.fx.push({type:'blood',x:tg.x,y:tg.y,t:0.6,dur:0.6,ang:tang});
        if(!sRes.dead){
          if(_isHead&&!G.simMode&&!SIM_RUN&&SND.hit&&playerAudibleAt(tg.x,tg.y,SKSanity.SOUND.shotR)){
            SND.hit(SND.volAt(tg.x,tg.y,0.92),true);
          }
          triggerHitFeedback(tg,tang,_isHead
            ? {text:'爆头 -'+sRes.dealt,crit:true,color:SKPal.sand,knockDist:0.34,knockDur:0.15,muteSnd:true}
            : {dmg:sRes.dealt,knockDist:0.28,knockDur:0.14});
          if(!G.spectMode&&tg===G.me)toast((_isHead?'被爆头 -':'被击中 -')+sRes.dealt+'！剩余血量 '+tg._extHp+'/'+hpMaxS);
          else if(!G.spectMode&&shooter===G.me){
            pushCombatFeedback('hit',(_isHead?'爆头 ':'命中 ')+(tg._isVip?'博士':tg.name)+' -'+sRes.dealt+fmtHitPts(_ptsS),_isHead?SKPal.sand:(tg._isVip?SKPal.sand:SKPal.sandBright));
            toast((_isHead?'爆头击中 ':'击中 ')+(tg._isVip?'博士':tg.name)+'（-'+sRes.dealt+' 血 · 剩 '+tg._extHp+' 血）');
          }
          return true;
        }
      }
      if(G.brawlMode&&tg.alien){
        const bHpMax=tg._brawlHpMax||((SKSanity.BRAWL&&SKSanity.BRAWL.hpBase)||100);
        let bDmgB=(bulletObj&&bulletObj.dmg!=null)
          ? bulletObj.dmg
          : ((SKSanity.BRAWL&&SKSanity.BRAWL.bulletDmg)||100);
        let _falloffBandB='full';
        if(bulletObj&&bulletObj.halfDmgDist>0&&global.SKWeaponEcon&&SKWeaponEcon.evalDamageFalloff){
          const _foB=SKWeaponEcon.evalDamageFalloff(bDmgB,bulletObj.traveled||0,bulletObj.halfDmgDist,bulletObj.maxDist||0,bulletObj.minDmgRatio,bulletObj.falloffBands);
          bDmgB=_foB.dmg;
          _falloffBandB=_foB.band;
        }
        if(_isHead)bDmgB=Math.max(1,Math.round(bDmgB*2.0));
        const bRes=SKSanity.hpDamage(tg._brawlHp==null?bHpMax:tg._brawlHp,bDmgB,bHpMax);
        tg._brawlHp=bRes.hp;
        _shotDealt=bRes.dealt;
        _shotDmgScored=true;
        if(!G.spectMode&&shooter===G.me){
          G._hitMarkerT=_isHead?0.30:0.22;
          G._hitMarkerFalloff=(_falloffBandB!=='full');
          G._hitMarkerHead=_isHead;
          if(bRes.dead)G._killMarkerT=0.45;
        }
        const _ptsB=scoreDmgFor(shooter,tg,bRes.dealt);
        addStat(shooter,_ptsB,'dmg',bRes.dealt);
        recordAssistDmg(shooter,tg);
        G.fx.push({type:'blood',x:tg.x,y:tg.y,t:0.6,dur:0.6,ang:tang});
        if(!bRes.dead){
          if(_isHead&&!G.simMode&&!SIM_RUN&&SND.hit&&playerAudibleAt(tg.x,tg.y,SKSanity.SOUND.shotR)){
            SND.hit(SND.volAt(tg.x,tg.y,0.92),true);
          }
          triggerHitFeedback(tg,tang,_isHead
            ? {text:'爆头 -'+bRes.dealt,crit:true,color:SKPal.sand,knockDist:0.34,knockDur:0.15,muteSnd:true}
            : {dmg:bRes.dealt,knockDist:0.28,knockDur:0.14});
          /* 2027-01-02 用户裁定：生化人类英雄步枪命中僵尸附带「击退 + 减速」（在 triggerHitFeedback 通用击退之后覆盖为英雄口径）：
             击退走 applyKnockback（三档母体常态距离减半、冲刺期间霸体免击退）；
             减速走 SKGadgets._gadgetSlow 通用通道（zombieEvo3CCImmune 三档母体免疫） */
          if(G.bioMode&&!shooter.alien&&shooter._brawlUlt){
            const BIOB=SKSanity.BIO||{};
            const _hKd=(BIOB.ultRifleKbDist!=null?BIOB.ultRifleKbDist:0.45)*(_isHead?1.22:1);
            const _hKs=(BIOB.ultRifleKbSec!=null?BIOB.ultRifleKbSec:0.16)*(_isHead?1.15:1);
            const _ccImmune=!!(BIOB.zombieEvo3CCImmune&&(tg._brawlEvo|0)>=((BIOB.zombieEvoNeed3)||8));
            const _hSr=Math.min(0.9,(BIOB.ultRifleSlowRatio!=null?BIOB.ultRifleSlowRatio:0.45)*(_isHead?1.22:1));
            const _hSs=(BIOB.ultRifleSlowSec!=null?BIOB.ultRifleSlowSec:1.2)*(_isHead?1.25:1);
            if(!_ccImmune&&global.SKGadgets&&SKGadgets.applySlow)SKGadgets.applySlow(tg,_hSr,_hSs);
            applyKnockback(tg,tang,_hKd,_hKs);
          }
          if(!G.spectMode&&tg===G.me)toast((_isHead?'被爆头 -':'被击中 -')+bRes.dealt+'！剩余血量 '+tg._brawlHp+'/'+bHpMax);
          else if(!G.spectMode&&shooter===G.me){
            pushCombatFeedback('hit',(_isHead?'爆头 ':'命中 ')+tg.name+' -'+bRes.dealt+'（剩 '+tg._brawlHp+' 血）',_isHead?SKPal.sand:undefined);
            toast((_isHead?'爆头击中 ':'击中 ')+tg.name+'（剩 '+tg._brawlHp+' 血）');
          }
          return true;
        }
      }
      {
        const _dPts=_shotDmgScored?0:scoreDmgFor(shooter,tg,1);
        const _kPts=scoreKillFor(shooter,tg);
        addStat(shooter,_dPts+_kPts,_shotDmgScored?null:'dmg',_shotDmgScored?0:1);
        addStat(shooter,0,'k',1);
        addStat(tg,0,'d',1);
        grantAssists(tg,shooter);
        const _feedWeapon=(bulletObj&&bulletObj.weaponId)?bulletObj.weaponId:((bulletObj&&bulletObj.isRifle)?'rifle':'pistol');
        pushKillFeed(shooter,tg,_feedWeapon,_dPts+_kPts,_isHead);
        if(!G.spectMode&&shooter===G.me){
          G._hitMarkerT=_isHead?0.32:0.24;
          G._hitMarkerHead=_isHead;
          G._killMarkerT=0.45;
          pushCombatFeedback('kill',(_isHead?'爆头击倒 ':'击倒 ')+tg.name+fmtPts(_dPts+_kPts),_isHead?SKPal.sand:undefined);
        }
      }
      if(G.bioMode&&tg.alien)_bioZombieEvoGain(tg,1);
      else if(G.brawlMode&&tg.alien)tg._brawlEvo=(tg._brawlEvo|0)+1;
      setAct(tg,'hurt',0.55,{ang:tang});
      G.fx.push({type:'impact',x:tg.x,y:tg.y,t:0.55,dur:0.55});
      G.fx.push({type:'blood',x:tg.x,y:tg.y,t:0.9,dur:0.9,ang:tang});
      if(playerAudibleAt(shooter.x,shooter.y,SKSanity.SOUND.shotR))SND.flesh(SND.volAt(tg.x,tg.y,0.5));
      tg.downed=true;tg.downAt=G.t;tg.path=null;tg.doing=0;
      tg.downSeq=(tg.downSeq||0)+1;
      tg._doing=null;tg._fix=null;tg._rv=null;tg._sv=null;tg._taskPt=null;
      tg.downX=tg.x;tg.downY=tg.y;tg.killedBy=shooter.i;
      triggerHitFeedback(tg,tang,{lethal:true,dmg:_shotDealt>0?_shotDealt:null,text:_isHead?(_shotDealt>0?('爆头 -'+Math.round(_shotDealt)+' 击倒!'):'爆头击倒!'):(_shotDealt>0?null:'击倒!')});
      killRushStart(shooter);
      tg.woundCause='shot';tg.downRoom=roomIdAt(tg.x,tg.y);tg.searched=false;
      logEvent('shoot',{actor:shooter.i,victim:tg.i,room:tg.downRoom,x:+tg.x.toFixed(1),y:+tg.y.toFixed(1)});
      screamFor(tg);
      if(G.brawlMode&&!shooter.alien&&tg.alien){
        G.brawlKills=(G.brawlKills|0)+1;
        /* 2027-01-02 用户裁定：人类守卫核心击杀僵尸/内鬼，原地掉落一个子弹包（生化模式不掉落） */
        brawlDropAmmoPack(tg);
        const crossed=brawlHumanEvoGain(shooter);
        const healKills=G.bioMode?((SKSanity.BIO&&SKSanity.BIO.killHealKills)||3):(BRW.killHealKills||4);
        shooter._brawlKillProg=(shooter._brawlKillProg|0)+1;
        if(shooter._brawlKillProg>=healKills){
          const hpMax=shooter._brawlHpMax||(BRW.hpBase||100);
          const healAmt=G.bioMode?((SKSanity.BIO&&SKSanity.BIO.killHealAmt)||100):(BRW.killHealAmt||100);
          const hRes=SKSanity.hpHeal(shooter._brawlHp==null?hpMax:shooter._brawlHp,healAmt,hpMax);
          if(hRes.gained>0){
            shooter._brawlKillProg-=healKills;
            shooter._brawlHp=hRes.hp;
            pushDmgPopup(shooter,'+'+hRes.gained,{color:SKPal.greenBright,dur:0.85});
          }
        }
        if(!G.spectMode&&shooter===G.me&&!G.bioMode){
          if(crossed.t1)toast('人类进化一档（'+evoNeedT1+'/'+evoNeedT1+'）！');
          if(crossed.t2)toast('人类进化二档（'+evoNeedT2+'/'+evoNeedT2+'）！血量上限 2 · 回充 '+t2Regen+'s');
        }
      }
      if(!G.spectMode&&tg===G.me){
        if(global.SKMiniGame&&SKMiniGame.isOpen())SKMiniGame.close();
        tg._mg=false;
        closeWheel(true);closeCams(true);closePipePick(true);closeSabPick(true);G.sabTarget=null;toast('你被击中，濒死');
      }
      if(G.extMode){
        const _mi=_extImpl();
        if(_mi&&_mi.onKill)_mi.onKill(_extCtx(),shooter,tg,'shot');
      }
      return true;
    }
    /* V4.9 枪口视觉锚点（与 render.js MUZZLE_ROW_Z 同源；单位：米）——仅用于抛壳高度等纯表现 */
    const MUZZLE_Z=[0.75,1.07,0.87,0.87];
    function spawnBullet(shooter,ang,isBurst,opts){
      if(!shooter||!shooter.alive||shooter.downed)return false;
      const BRW=SKSanity.BRAWL||{};
      const isRifle=!!(opts&&opts.isRifle);
      const bSpd=(opts&&opts.bulletSpeed>0)?opts.bulletSpeed:(BRW.bulletSpeed||30);
      const bDist=(opts&&opts.maxDist>0)?opts.maxDist:(BRW.bulletMaxDist||((BRW.knifeThrowSpeed||12)*4.5));
      const halfDmgDist=(opts&&opts.halfDmgDist>0)?opts.halfDmgDist:0;
      const minDmgRatio=(opts&&opts.minDmgRatio!=null)?opts.minDmgRatio:0.5;
      const falloffBands=(opts&&Array.isArray(opts.falloffBands))?opts.falloffBands:null;
      const bDmg=(opts&&opts.dmg!=null)?opts.dmg:null;
      const wSlot=(opts&&opts.weaponSlot)||1;
      /* V4.4+ 击杀播报武器标记：子弹携带真实武器 id（rifle/smg/shotgun/lmg/dmr/pistol…），缺省按弹道类型回退 */
      const wId=(opts&&opts.weaponId)||(isRifle?'rifle':'pistol');
      setAct(shooter,'shoot',isRifle?0.16:0.35,{ang});
      G.bullets=G.bullets||[];
      /* 子弹碰撞起点保持 0.42m（与旧版模拟完全一致，不动物理）；视觉枪口高度由 render.js MUZZLE_ROW_Z 对齐精灵 */
      const _mrc=Math.cos(ang), _mrs=Math.sin(ang);
      const _mRow=(Math.abs(_mrc)>=Math.abs(_mrs))?(_mrc<0?2:3):(_mrs>0?0:1);
      const mx=shooter.x+Math.cos(ang)*0.42, my=shooter.y+Math.sin(ang)*0.42;
      /* 贴墙开火：枪口偏移点与射手之间被墙阻挡时，子弹起点回退到射手本体坐标 */
      const muzzleBlocked=!losBulletNow(shooter.x,shooter.y,mx,my);
      const bx=muzzleBlocked?shooter.x:mx, by=muzzleBlocked?shooter.y:my;
      G.bullets.push({
        owner:shooter.i,
        sx:bx,sy:by,
        x:bx,y:by,
        vx:Math.cos(ang)*bSpd,vy:Math.sin(ang)*bSpd,
        spd:bSpd,ang,
        t:bDist/bSpd,
        traveled:0,
        halfDmgDist,
        maxDist:bDist,
        minDmgRatio,
        falloffBands,
        flyByPlayed:false,
        isBurst:!!isBurst,isRifle,dmg:bDmg,weaponSlot:wSlot,weaponId:wId,
        isAds:!!(opts&&opts.isAds),
        noHead:opts&&opts.noHead!=null?!!opts.noHead:((shooter!==G.me&&global.SKBotBase&&SKBotBase.getDiffProfile)?!SKBotBase.getDiffProfile(G,shooter).allowHeadshot:false),
        rawAng:(opts&&opts.rawAng!=null)?opts.rawAng:null,
        fromX:(opts&&opts.fromX!=null)?opts.fromX:shooter.x,
        fromY:(opts&&opts.fromY!=null)?opts.fromY:shooter.y
      });
      G.fx.push({type:'muzzle',x:mx,y:my,t:isRifle?0.12:0.18,dur:isRifle?0.12:0.18,ang,wid:wId});
      /* 黄铜弹壳抛壳粒子（纯表现层，向枪身右侧后方带抛物线弹出） */
      const ejAng=ang+(Math.cos(ang)>=0?Math.PI*0.62:-Math.PI*0.62)+(Math.random()-0.5)*0.35;
      const ejSpd=1.6+Math.random()*0.9;
      G.fx.push({type:'shell',x:shooter.x+Math.cos(ang)*0.22,y:shooter.y+Math.sin(ang)*0.22,
        vx:Math.cos(ejAng)*ejSpd,vy:Math.sin(ejAng)*ejSpd,z:MUZZLE_Z[_mRow]-0.18,vz:2.2+Math.random()*0.7,
        rot:Math.random()*6.28,vrot:(Math.random()>0.5?1:-1)*(12+Math.random()*10),t:0.55,dur:0.55});
      if(playerAudibleAt(shooter.x,shooter.y,SKSanity.SOUND.shotR)){
        const nowMs=performance.now();
        const minGap=isRifle?90:0;
        if(!minGap||!G._lastRifleShotSfxMs||(nowMs-G._lastRifleShotSfxMs)>=minGap){
          if(isRifle)G._lastRifleShotSfxMs=nowMs;
          SND.shot(SND.volAt(shooter.x,shooter.y,isRifle?0.78:0.95));
        }
      }
      hear(shooter.x,shooter.y,'shot',1.15,shooter===G.me);
      if(!G.brawlMode){
        noticeAction(shooter,shooter.x,shooter.y,7,'shot',null);
        aiHear('shot',shooter.x,shooter.y,SKSanity.SOUND.shotR,{actor:shooter,victim:null});
        if(secPreemptArrest(shooter)&&shooter===G.me)toast('在保安视野内开枪，被直接拘捕！');
      }
      /* 枪声 / 枪口焰线索（竞技模式 AI 受袭还击用；母底模块缺失时静默跳过） */
      if(global.SKBotAlert&&typeof global.SKBotAlert.noteShot==='function'){
        try{ global.SKBotAlert.noteShot(G,shooter,ang,bx,by,isRifle); }catch(_){}
      }
      return true;
    }
    function fireShot(shooter,target){
      if(!shooter||!target||!target.alive||target.downed)return false;
      if((G.brawlMode||(G.extMode&&!G.ffaMode))&&shooter.alien===target.alien)return false;
      /* AI 灵敏度（非玩家开火才读取）：瞄准滞后 + 额外散布 + 爆头开关；血量/伤害/弹匣一律不动。
         瞄准滞后基准角统一走母体 SKBotBase.aimTargetAngle（与 boss 等自定义弹道同源） */
      let diff=null, baseAng=Math.atan2(target.y-shooter.y,target.x-shooter.x);
      if(shooter!==G.me&&global.SKBotBase&&typeof SKBotBase.aimTargetAngle==='function'){
        const aiAim=SKBotBase.aimTargetAngle(G,shooter,target,Math.atan2(target.y-shooter.y,target.x-shooter.x));
        baseAng=aiAim.ang; diff=aiAim.diff;
      }
      const extraSpread=diff&&diff.extraSpreadRad>0?diff.extraSpreadRad:0;
      const noHeadFlag=!!(diff&&!diff.allowHeadshot);
      if(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G)){
        const res=SKWeaponEcon.consumeShot(G,shooter);
        if(!res.ok)return false;
        if(G.simMode&&G.simStats){
          G.simStats.shots++;
          if(shooter.alien)G.simStats.alienShots++; else G.simStats.humanShots++;
        }
        G.pendingCrime=shooter.i;
        const _bMeta={
          isRifle:res.isRifle,dmg:res.dmg,weaponSlot:res.slot,weaponId:res.weaponId||'rifle',noHead:noHeadFlag,
          bulletSpeed:res.bulletSpeed,halfDmgDist:res.halfDmgDist,maxDist:res.maxDist,minDmgRatio:res.minDmgRatio,falloffBands:res.falloffBands
        };
        /* V4.4+ 多弹丸主武器（双管霰弹 8 弹丸）：每颗沿 ±pelletFan 均匀扇面 + 单丸动态抖动 */
        const _pellets=Math.max(1,res.pelletCount|0);
        if(_pellets>1){
          let _any=false;
          for(let _pi=0;_pi<_pellets;_pi++){
            const _fan=(res.pelletFan||res.spreadRad||0.2)*((( _pi/(_pellets-1))-0.5)*2);
            let _ang=baseAng+_fan+(Math.random()*2-1)*(res.pelletJitter||0);
            if(extraSpread>0)_ang+=(Math.random()*2-1)*extraSpread;
            if(spawnBullet(shooter,_ang,false,_bMeta))_any=true;
          }
          return _any;
        }
        let ang=baseAng;
        if(res.spreadRad>0){
          ang+=(Math.random()*2-1)*res.spreadRad;
        }
        if(extraSpread>0){
          ang+=(Math.random()*2-1)*extraSpread;
        }
        return spawnBullet(shooter,ang,false,_bMeta);
      }
      if(shooter.bullet<1)return false;
      shooter.bullet--;
      if(G.simMode&&G.simStats){
        G.simStats.shots++;
        if(shooter.alien)G.simStats.alienShots++; else G.simStats.humanShots++;
      }
      G.pendingCrime=shooter.i;
      let ang=baseAng;
      if(extraSpread>0)ang+=(Math.random()*2-1)*extraSpread;
      return spawnBullet(shooter,ang,false,{noHead:noHeadFlag,isRifle:false});
    }
    function knifeBot(a,kind){
      if(!a||a.knife<1)return false;
      if(botDead(kind))return false;
      if(isBotProtected(kind)){
        notifyBotProtected(kind,a);
        return false;
      }
      const p=botPos(kind); if(!p)return false;
      if(Math.hypot(p.x-a.x,p.y-a.y)>=1.8)return false;
      if(!losNow(a.x,a.y,p.x,p.y))return false;
      if(kind==='secbot'&&secPreemptArrest(a)){
        if(a===G.me)toast('在保安视野内正面出刀，被先发制人拘捕！');
        return false;
      }
      a.knife--;
      if(a.alien&&(a.knife|0)<1&&!(a.knifeCD>0))a.knifeCD=(SKSanity.KNIFE&&SKSanity.KNIFE.cooldown)||55;
      if(!damageBot(kind,a,'knife')){ a.knife++; a.knifeCD=0; return false; }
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
      /* 共同目标：保安 8 米内有活人（非队友），且至少一名队友也在朝他靠 */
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
    function damageBot(kind,attacker,cause,dmgAsked){
      if(!G||G.over||!attacker||!attacker.alive||attacker.downed||attacker.detained)return false;
      if(kind!=='secbot'&&kind!=='medbot')return false;
      if(G.extMode==='escort'&&!attacker.alien)return false;
      if(botDead(kind))return false;
      if(isBotProtected(kind)){
        notifyBotProtected(kind,attacker);
        return false;
      }
      /* 护送模式医疗间 200 等效治疗护盾：治疗期间医疗无人机被命中优先由护盾吸收，不掉耐久也不被击毁 */
      if(G.extMode==='escort'&&kind==='medbot'){
        const _escB=_extImpl();
        if(_escB&&typeof _escB.absorbMedShield==='function'){
          const _mbCfg=(SKSanity.MODES_EXT&&SKSanity.MODES_EXT.escort)||{};
          const _mbDmg=_mbCfg.vipBulletDmg!=null?_mbCfg.vipBulletDmg:50;
          const _absB=_escB.absorbMedShield(G,_mbDmg,{source:cause||'shot',attacker:attacker,onBot:true});
          if(_absB&&_absB.absorbed>0){
            const _bpM=botPos(kind);
            if(_bpM)pushDmgPopup({x:_bpM.x,y:_bpM.y},'护盾 -'+_absB.absorbed,{color:SKPal.n150,dur:0.8});
            if(_bpM)G.fx.push({type:'shield',x:_bpM.x,y:_bpM.y,t:0.55,dur:0.55});
            if(!G.spectMode&&attacker===G.me)toast('医疗无人机护盾吸收 -'+_absB.absorbed+'（护盾剩余 '+Math.max(0,_absB.hp|0)+'）');
            return true;
          }
        }
      }
      const p=botPos(kind); if(!p)return false;
      /* V4.3.2（仅 Map 2 护送）：机器人血量 300，按实际伤害扣血（子弹/手雷 50，刀 50）；经典模式保持每次 1 点 */
      let hpDec = 1;
      if (G && G.extMode === 'escort') {
        const _escCfg = (SKSanity.MODES_EXT && SKSanity.MODES_EXT.escort) || {};
        if (dmgAsked != null && isFinite(dmgAsked) && dmgAsked > 0) hpDec = Math.round(dmgAsked);
        else hpDec = _escCfg.bulletDmg != null ? _escCfg.bulletDmg : 50;
      }
      const hp=botHp(kind)-hpDec;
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
        toast(nm+'已击毁！');
      }else{
        const maxHp=(G.botHpMax&&G.botHpMax[kind])||((SKSanity.BOT&&(kind==='secbot'?SKSanity.BOT.secbotHp:SKSanity.BOT.medbotHp))||2);
        toast(nm+'装甲受损 · 剩余 '+G.botHp[kind]+'/'+maxHp);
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
      if(isBotProtected(kind)){
        notifyBotProtected(kind,shooter);
        return false;
      }
      const p=botPos(kind); if(!p)return false;
      if(!inShotCone(shooter,p.x,p.y))return false;
      if(kind==='secbot'&&secPreemptArrest(shooter)){
        if(shooter===G.me)toast('在保安视野内开枪，被先发制人拘捕！');
        return false;
      }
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
      SND.shot(SND.volAt(shooter.x,shooter.y,0.95,SKSanity.SOUND.shotR));hear(shooter.x,shooter.y,'shot',1.15);
      damageBot(kind,shooter,'shot');
      return true;
    }
    function aimAssistTarget(shooter,rawAng){
      if(!shooter)return null;
      const SH=SKSanity.SHOT;
      const maxR=SH.range||8;
      const half=(SH.assistCone||Math.PI*50/180)*0.5;
      const closeR=SH.assistCloseR||2.2;
      const closeHalf=(SH.assistCloseCone||Math.PI*140/180)*0.5;
      let best=null,bestScore=1e9,bestAng=rawAng;
      for(const a of G.agents){
        if(a===shooter||!a.alive||a.downed)continue;
        if(G.brawlMode&&a.alien===shooter.alien)continue;
        const d=Math.hypot(a.x-shooter.x,a.y-shooter.y);
        if(d>maxR)continue;
        if(!losNow(shooter.x,shooter.y,a.x,a.y))continue;
        const ang=Math.atan2(a.y-shooter.y,a.x-shooter.x);
        let dd=Math.abs(ang-rawAng);
        if(dd>Math.PI)dd=2*Math.PI-dd;
        const lim=(d<=closeR)?closeHalf:half;
        if(dd>lim)continue;
        /* 优先吸着鼠标真正指着的目标；近身仅作轻微加权，避免抢准星 */
        const score=dd+d*0.025;
        if(score<bestScore){bestScore=score;best=a;bestAng=ang;}
      }
      if(G.extMode){
        const _miA=_extImpl();
        if(_miA&&_miA.extraAimTargets){
          const extras=_miA.extraAimTargets(_extCtx())||[];
          for(const tg of extras){
            if(!tg||!tg.alive)continue;
            const d=Math.hypot(tg.x-shooter.x,tg.y-shooter.y);
            if(d>maxR)continue;
            if(!losNow(shooter.x,shooter.y,tg.x,tg.y))continue;
            const ang=Math.atan2(tg.y-shooter.y,tg.x-shooter.x);
            let dd=Math.abs(ang-rawAng);
            if(dd>Math.PI)dd=2*Math.PI-dd;
            const lim=(d<=closeR)?closeHalf:half;
            if(dd>lim)continue;
            const score=dd+d*0.025;
            if(score<bestScore){bestScore=score;best=tg;bestAng=ang;}
          }
        }
      }
      if(!best)return null;
      return {target:best,ang:bestAng};
    }
    function shoot(isAuto){
      const me=G.me;
      if(G.over||G.meet||G.inspect)return;
      if(_ctrlPrepActive())return; /* 开局准备期不可开枪 */
      if(!me.alive||me.downed||me.detained)return;
      me._respawnNoFire=false; /* V4.7：保护期内一旦开火即关闭立即换包窗口，后续切包只标记下次复活生效 */
      /* 护送模式伏击方激活 [3] 手雷槽时：开火键（左键/空格/触控）直接复用现有手雷抛物线投掷；自动连发不触发 */
      if(G.extMode==='escort'&&me.alien&&me._activeSlot===3){
        if(isAuto)return;
        const _miN=_extImpl();
        if(_miN&&_miN.onAltDown){
          _miN.onAltDown(_extCtx(),me);
          if(_miN.onAltUp)_miN.onAltUp(_extCtx(),me);
        }
        return;
      }
      /* 生化普通人类激活 [3/4/5] 投掷物栏：开火键（左键/空格/触控）即点即投（护送同款 down+up 连招）；自动连发不触发 */
      if(G.bioMode&&!me.alien&&!me._brawlUlt&&me._activeSlot>=3&&me._activeSlot<=5){
        if(isAuto)return;
        if(startBioNadeCharge())bioPlayerThrowGrenade(me);
        return;
      }
      const isRifleMode=!!(global.SKWeaponEcon&&SKWeaponEcon.isRifleMode(G));
      let shotMeta=null;
      if(isRifleMode){
        const res=SKWeaponEcon.consumeShot(G,me);
        if(!res.ok){
          if(!isAuto){
            if(res.reason==='reloading'&&res.autoReload){
              SND.interact();
              toast('弹匣打空，自动换弹中…');
            }else if(res.reason==='empty'){
              SND.click();
              const _shopOn=!!(global.SKWeaponEcon&&SKWeaponEcon.isShopEnabled&&SKWeaponEcon.isShopEnabled(G));
              const _pNm=(SKWeaponEcon.getWeaponName&&SKWeaponEcon.getPrimaryId)?SKWeaponEcon.getWeaponName(SKWeaponEcon.getPrimaryId(G,me)):'主武器';
              const _sNm=(SKWeaponEcon.getWeaponName&&SKWeaponEcon.getSecondaryId)?SKWeaponEcon.getWeaponName(SKWeaponEcon.getSecondaryId(G,me)):'副武器';
              toast((me._weaponSlot===2)?(_sNm+'弹药已空 · 按 1 切'+_pNm+'或拾取子弹包'):(_shopOn?(_pNm+'弹药已空 · 按 Z 买两个弹匣或拾取子弹包'):(_pNm+'弹药已空 · 按 2 切换'+_sNm+'，备弹每 5 秒自动恢复')));
            }
          }
          return;
        }
        shotMeta=res;
      }else{
        if(me.bullet<1){toast('没有子弹');return;}
      }
      const rawAng=shotAimAng(me);
      let botKind=null;
      /* 机器人也是实体目标：鼠标靠近机器人时才把枪口切过去，避免误伤巡逻单位 */
      if(!isRifleMode){
        for(const kind of ['secbot','medbot']){
          if(botDead(kind))continue;
          const p=botPos(kind); if(!p)continue;
          const aimD=Math.hypot((G.aimX||me.x)-p.x,(G.aimY||me.y)-p.y);
          if(aimD<1.2&&inShotCone(me,p.x,p.y)){
            botKind=kind;
          }
        }
        if(botKind){fireShotBot(me,botKind);return;}
      }
      /* 2026-12-20：强辅助瞄准（去强锁）。±25° 或贴脸 ≤2.2 米（±70°）内强力吸附至最接近准星的目标，偏移过大则按真实鼠标方向自由发射 */
      const SH=SKSanity.SHOT;
      const isAds=!!me._ads;
      const hit=aimAssistTarget(me,rawAng);
      let aimAng=rawAng;
      if(hit){
        let err=hit.ang-rawAng;
        while(err>Math.PI)err-=2*Math.PI;
        while(err<-Math.PI)err+=2*Math.PI;
        if(isAds){
          /* 开镜状态下禁用大角度强吸附，仅保留 ±7° 极轻微稳准，确保指哪打哪与真实爆头手感 */
          if(Math.abs(err)<=0.12)aimAng=rawAng+err*0.22;
        }else{
          aimAng=rawAng+err*(SH.assistStrength||0.95);
        }
      }
      if(shotMeta&&Math.max(1,shotMeta.pelletCount|0)>1){
        /* V4.4+ 双管霰弹：多弹丸按 ±pelletFan 扇面 + 单丸动态抖动扇形出膛 */
        const _pn=Math.max(1,shotMeta.pelletCount|0);
        const _pMeta={
          isRifle:shotMeta.isRifle,dmg:shotMeta.dmg,weaponSlot:shotMeta.slot,weaponId:shotMeta.weaponId||'shotgun',
          bulletSpeed:shotMeta.bulletSpeed,halfDmgDist:shotMeta.halfDmgDist,maxDist:shotMeta.maxDist,minDmgRatio:shotMeta.minDmgRatio,falloffBands:shotMeta.falloffBands,
          isAds,rawAng,fromX:me.x,fromY:me.y
        };
        for(let _pi=0;_pi<_pn;_pi++){
          const _fan=(shotMeta.pelletFan||shotMeta.spreadRad||0.2)*(((_pi/(_pn-1))-0.5)*2);
          const _ang=aimAng+_fan+(Math.random()*2-1)*(shotMeta.pelletJitter||0);
          spawnBullet(me,_ang,false,_pMeta);
        }
      }else if(shotMeta&&shotMeta.spreadRad>0){
        aimAng+=(Math.random()*2-1)*shotMeta.spreadRad;
        spawnBullet(me,aimAng,false,shotMeta?{
          isRifle:shotMeta.isRifle,dmg:shotMeta.dmg,weaponSlot:shotMeta.slot,weaponId:shotMeta.weaponId||'rifle',
          bulletSpeed:shotMeta.bulletSpeed,halfDmgDist:shotMeta.halfDmgDist,maxDist:shotMeta.maxDist,minDmgRatio:shotMeta.minDmgRatio,falloffBands:shotMeta.falloffBands,
          isAds,rawAng,fromX:me.x,fromY:me.y
        }:{isAds,rawAng,fromX:me.x,fromY:me.y});
      }else if(!isRifleMode){
        const pSpread=isAds?0.003:0.028;
        aimAng+=(Math.random()*2-1)*pSpread;
        spawnBullet(me,aimAng,false,{isAds,rawAng,fromX:me.x,fromY:me.y,weaponId:'pistol'});
      }else{
        spawnBullet(me,aimAng,false,shotMeta?{
          isRifle:shotMeta.isRifle,dmg:shotMeta.dmg,weaponSlot:shotMeta.slot,weaponId:shotMeta.weaponId||'rifle',
          bulletSpeed:shotMeta.bulletSpeed,halfDmgDist:shotMeta.halfDmgDist,maxDist:shotMeta.maxDist,minDmgRatio:shotMeta.minDmgRatio,falloffBands:shotMeta.falloffBands,
          isAds,rawAng,fromX:me.x,fromY:me.y
        }:{isAds,rawAng,fromX:me.x,fromY:me.y,weaponId:'pistol'});
      }
      G.pendingCrime=me.i;
      if(G.simMode&&G.simStats){
        G.simStats.shots++;
        if(me.alien)G.simStats.alienShots++; else G.simStats.humanShots++;
      }
      if(!isRifleMode)me.bullet--;
      if(shotMeta&&shotMeta.autoReload){
        SND.interact();
        toast('弹匣打空，自动换弹中…');
      }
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
      if(!canInteractCorpse(G))return; /* 生化 / 扩展模式禁止尸体交互 */
      if(_ctrlPrepActive())return; /* 开局准备期不可搜尸 */
      if(!me.alive){toast('幽灵无法触碰尸体');return;}
      if(me.downed||me.detained||(me.stunT||0)>0){toast('你现在动不了');return;}
      if(me.doing>0)return;
      const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
      const b=bodyNear(sr);
      if(!b){toast('附近没有尸体或伤者');return;}
      if(!b.searched){
        /* R20.5：尸体被拖动时不能搜查 —— 与 AI 的扫描共用 draggedBy==null 这一条判据，
           不许出现"人正被拖着走，另一边还能对着他读条取证"。已检查过的只读记录，不受限。 */
        if(b.draggedBy!=null){toast('尸体正被拖动，无法搜查');return;}
        me.path=null;me.moving=false;
        const sDur=G.tutorialMode?1.0:SKSanity.STAND.search;
        me.doing=sDur; me._dur=sDur; me._doing='search'; me._sv=b.i;
        SND.search();
        toast(b.alive?'检查伤情中…':'搜尸取证中…');
        return;
      }
      if(G.inspect)closeBodyCard();else openBodyCard(b);
    }
    function openBodyCard(b){
      if(!canInteractCorpse(G))return; /* 生化 / 扩展模式不弹尸检/伤情卡 */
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
        row('检查',b.searched?'已检查 · 伤口与拖拽痕迹完整':'未检查 · 按 '+kSrc()+' 检查伤情',!b.searched);
        row('凶手',G.dev&&b.killedBy!=null?G.agents[b.killedBy].name:'无法判断');
      }else{
        row('状态','已死亡');
        row('死因',bodyWound(b));
        row('死亡地点',roomNameById(b.deathRoom));
        row('死亡时间','第 '+G.night+' 夜 · 倒计时约 '+Math.max(0,Math.round(b.deathAt||0))+'s');
        row('尸体',b.bodyMoved?'被移动过 · 现场被布置':'未被移动',b.bodyMoved);
        row('检查',b.searched?'已检查 · 伤口与拖拽痕迹完整':'未检查 · 按 '+kSrc()+' 搜尸取证，物资需手动拿取',!b.searched);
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
      if(!canInteractCorpse(G))return; /* 生化 / 扩展模式禁止拖尸 */
      if(_ctrlPrepActive())return; /* 开局准备期不可拖拽 */
      if(!me.alive){toast('幽灵无法拖拽');return;}
      if(me.downed||me.detained||(me.stunT||0)>0){toast('你现在动不了');return;}
      if(G.drag!=null){ releaseDrag(); return; }
      const sr=(SKSanity.REACH&&SKSanity.REACH.search)||1.3;
      const b=bodyNear(sr);
      if(!b){toast('附近没有尸体或伤者');return;}
      if(b.draggedBy!=null){toast('已经有人在拖这具身体');return;}
      if(startDrag(me,b,true)){
        const bp0=bodyPos(b);
        if(bp0)noticeAction(me,bp0[0],bp0[1],6,'drag',b);
        aiHear('drag',me.x,me.y,8,{actor:me});
        SND.drag(0.7); hear(me.x,me.y,'drag',0.8,true);
        toast('拖拽 '+b.name+' · 移动变慢，再按 '+kDrg()+' 放下');
      }
    }
    function toast(s){ G.msg=s; G.msgT=2.6; }
    /* 全模式通用命中/击杀反馈：准星 X 标记 + 顶部播报胶囊（零 DOM 回流） */
    function pushCombatFeedback(kind,text,col){
      if(!G||G.simMode||G.spectMode)return;
      const isKill=(kind==='kill');
      G.hitMarkT=isKill?0.42:0.20;
      G.hitMarkMax=G.hitMarkT;
      G.hitMarkKill=isKill;
      G.killFeed=G.killFeed||[];
      G.killFeed.unshift({text:String(text||''),kind:isKill?'kill':'hit',col:col||(isKill?SKPal.red:SKPal.sandBright),t:isKill?3.0:2.0,dur:isKill?3.0:2.0});
      if(G.killFeed.length>3)G.killFeed.length=3;
    }
    /* 左上角实时竞技击杀播报（仅非推理模式：人鬼/生化/全部扩展对抗模式） */
    /* 得分文案工具：只在真正有分时追加「+N 分」，避免出现「+0 分」「（+0 分）」 */
    function fmtPts(pts){
      let raw=Number(pts)||0;
      /* 3 倍积分换算仅对开启积分商店的模式生效；护送模式按原始分显示 */
      if(raw>0&&G&&global.SKWeaponEcon&&SKWeaponEcon.isShopEnabled(G)){
        const mul=(SKWeaponEcon.getConfig&&SKWeaponEcon.getConfig().shop&&SKWeaponEcon.getConfig().shop.scoreMul)||3;
        const cmul=(G.bioMode&&typeof SKWeaponEcon.getCreditMul==='function')?SKWeaponEcon.getCreditMul(G,G.me):1;
        raw=raw*mul*cmul;
      }
      const n=Math.round(raw);
      return n>0?(' · +'+n+' 分'):'';
    }
    function fmtHitPts(pts){ const n=Math.round(Number(pts)||0); return n>0?('（+'+n+' 分）'):''; }
    function pushKillFeed(killer,victim,weapon,scoreGain,headshot){
      if(!G||G.simMode)return;
      if(!G.brawlMode&&!G.bioMode&&!G.extMode)return;
      const kName=killer?(killer._isVip?'博士':(killer.name||'未知')):'环境';
      const vName=victim?(victim._isVip?'博士':(victim.name||'未知')):'目标';
      const _pts=Math.max(0,Math.round(Number(scoreGain)||0));
      const campColor=a=>{
        if(!a)return SKPal.n250;
        if(a._isBoss||a.isMob)return SKPal.sand;
        if(a._isVip)return SKPal.sand;
        if(a.alien)return SKPal.red;
        return SKPal.n250;
      };
      const isMe=!!(G.me&&!G.spectMode&&(killer===G.me||victim===G.me));
      const killerIsMe=!!(G.me&&!G.spectMode&&killer&&killer===G.me);
      G.arenaFeed=G.arenaFeed||[];
      G.arenaFeed.unshift({
        kName, vName,
        kCol:campColor(killer),
        vCol:campColor(victim),
        weapon:weapon||'gun',
        headshot:!!headshot,
        pts:_pts,
        isMe,
        killerIsMe,
        age:0,
        t:5.0,
        dur:5.0
      });
      if(G.arenaFeed.length>5)G.arenaFeed.length=5;
    }
    function scoreDmgFor(attacker,victim,dealt){
      const SC=SKSanity.SCORE||{};
      const n=Math.max(0,Math.round(Number(dealt)||0));
      if(n<=0)return 0;
      const takeAcc=(key,div,pts)=>{
        const d=Math.max(1,div|0);
        if(!attacker)return Math.floor(n/d)*pts;
        const st=ensureStat(attacker);
        const cur=(st[key]||0)+n;
        const chunks=Math.floor(cur/d);
        st[key]=cur-chunks*d;
        return chunks*pts;
      };
      if(G&&(G.extMode==='control'||G.extMode==='demolition')){
        return takeAcc('_dmgAccCtrl',SC.controlDmgDiv||50,SC.controlDmgPts!=null?SC.controlDmgPts:1);
      }
      if(G&&G.extMode==='escort'){
        if(victim&&victim._isVip){
          return takeAcc('_dmgAccVip',SC.escortVipDmgDiv||50,SC.escortVipDmg!=null?SC.escortVipDmg:4);
        }
        if(attacker&&attacker.alien){
          return takeAcc('_dmgAccGuard',SC.escortGuardDmgDiv||50,SC.escortGuardDmg!=null?SC.escortGuardDmg:1);
        }
      }
      if(G&&(G.extMode||G.brawlMode)){
        return takeAcc('_dmgAcc',SC.dmgDiv||34,SC.dmg!=null?SC.dmg:2);
      }
      return (SC.dmg!=null?SC.dmg:2)*n;
    }
    function scoreKillFor(attacker,victim){
      const SC=SKSanity.SCORE||{};
      if(G&&(G.extMode==='control'||G.extMode==='demolition')){
        return SC.killHuman!=null?SC.killHuman:10;
      }
      if(G&&G.extMode==='escort'&&victim&&victim.alien){
        return SC.escortKillAmbush!=null?SC.escortKillAmbush:10;
      }
      return victim&&victim.alien?(SC.killAlien!=null?SC.killAlien:6):(SC.killHuman!=null?SC.killHuman:10);
    }
    /* 大横幅（2026-11-18）：给"终结者时刻"这类**全局状态切换**一个看得见的宣告。
       toast 只有 14px、2.6 秒、贴屏幕底部，玩家在跑图时根本不会注意；
       这里用屏幕中上方的大字 + 淡入淡出，不占 DOM、不影响布局。 */
    function banner(text,dur,title){ G.banner={text:text,t:dur||3.2,dur:dur||3.2,title:title||null}; }
    function pulseHud(id){
      const el=document.getElementById(id);
      if(!el)return;
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
      setTimeout(()=>el.classList.remove('pop'),800);
    }
    /* ---------------- 音效（已拆至 js/engine/audio.js#SKAudio） ---------------- */
    const SND=SKAudio.create({getMe:()=>(typeof G!=="undefined"&&G)?G.me:null,isSim:()=>SIM_RUN});

    const ROW=SKT2Space.ROW;  /* 真源 js/t2/space.js；另有两处直接使用 ROW */
    
    /* ---------------- 渲染（已拆至 js/view/render.js#SKRender） ---------------- */
    let _render = null;
    function _ensureRender(){
      if(_render)return _render;
      _render=SKRender.create({
        cv,ctx,M,IMG,VIEW,ROW,SX,SY,WX,WY,CW,
        getG:()=>G,getDpr:()=>dpr,ready,mapReady,rtImg,furnSprite,roomIdAt,roomNameById,
        camFocus,updateCamera,bodyNear,bodyPos,botPos,breakerPuller,
        collectInteractions,doorScanRule,inKnifeArc,isMyMate,lastAlienEvo,
        losNow,losBulletNow,nearPoint,observerVisionAt,renderDevPanel,roundTableClaimSpot,
        roundTableCover,secJail,shotAimAng,supplyCoolLeft,actOffset,canSee,
        visibleAt,seatNo,tagName,corridorLampPos,pipeTint,rowForAng,dirAng,workStyle,k1,
        inCorr,roomAt,losWalls,DOOR_SCAN_TIME,
        ALIEN_DARK_R,HUMAN_DARK_R,HUMAN_LIGHT_R,
        MEDBOT_CHARGES,MEDBOT_COOLDOWN,MEDBOT_HEAL_TIME,SEC_ARC,SEC_RANGE,SEC_USES_MAX
      });
      return _render;
    }
    function draw(dt){ return _ensureRender().draw(dt); }
    function drawFog(){ return _ensureRender().drawFog(); }
    function drawMini(){ return _ensureRender().drawMini(); }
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
      if(G.dev||!G.fogOn||(G.brawlMode&&!G.brawlFog)||(G.extMode&&G.extVis===0)||!G.me.alive||(!G.spectMode&&lastAlienEvo(G.me)))return true;
      const me=G.me;
      const isAlienVis=(G.extMode==='control'||G.extMode==='demolition')?false:(me.alien||!!(G.bioMode&&me._brawlUlt));
      return observerVisionAt(me.x,me.y,isAlienVis,
        Math.atan2(G.aimY-me.y,G.aimX-me.x),x,y);
    }
    function canSee(a){
      if(!G.me.alive||G.dev||(G.brawlMode&&!G.brawlFog)||(G.extMode&&G.extVis===0)||(!G.spectMode&&lastAlienEvo(G.me)))return true;
      if(G.bioMode&&a&&a._brawlUlt&&a.alive&&!a.downed)return true;
      return visibleAt(a.x,a.y);
    }
    cv.addEventListener('mousemove',e=>{if(DEAD||!G)return;if(global.SKTouch&&SKTouch.isTouchMode())return;MOUSE_SX=e.clientX;MOUSE_SY=e.clientY;G.aimX=WX(e.clientX);G.aimY=WY(e.clientY);G._mouseAimT=G.t;});
    
    /* ---------------- HUD（已拆至 js/view/hud.js#SKHud） ---------------- */
    const _hudCtx={getG:()=>G,M,isSim:()=>SIM_RUN,winPts:WIN_PTS,ghostTaskCap:GHOST_TASK_CAP,roomNameById,seatNo,knifeLockLeft,toast,
      slotAction:act=>{
        if(!G||!G.brawlMode||!G.me||!G.me.alien||G.paused||G.over||G.meet||G.inspect||G.pipePick)return false;
        const me=G.me;
        if(!me.alive||me.downed||me.detained)return false;
        if(act==='melee_knife'){attack();return true;}
        if(act==='throw_knife'){if(!throwKnife(me,shotAimAng(me))&&(me._brawlThrowCD||0)>0&&!G.spectMode)toast('飞刀冷却中：还需 '+Math.ceil(me._brawlThrowCD)+' 秒');return true;}
        if(act==='dash'){if(!brawlAlienDash(me)&&(me._brawlDashCD||0)>0&&!G.spectMode)toast('短期加速冷却中：还需 '+Math.ceil(me._brawlDashCD)+' 秒');return true;}
        if(act==='pipe'){openPipePick();return true;}
        return false;
      }};
    function renderTaskList(){ return SKHud.renderTaskList(_hudCtx); }
    function syncHud(){ return SKHud.sync(_hudCtx); }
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
    const eLobby=document.getElementById('e-lobby');
    if(eLobby)eLobby.onclick=()=>exitToMenu();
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
    /* ---------------- 无头批量模拟（已拆至 js/sim/runner.js#SKSim） ---------------- */
    let _sim = null;
    function _ensureSim(){
      if(_sim)return _sim;
      _sim=SKSim.create({
        getG:()=>G,getSimRun:()=>SIM_RUN,setSimRun:v=>{SIM_RUN=v;},
        newGame,update,startVote,closeVote,finishMeeting,NIGHT
      });
      return _sim;
    }
    function simGame(opts){ return _ensureSim().simGame(opts); }

    global.SKV3._t={
      G:()=>G,
      newGame:()=>newGame(),
      coverBlocksRay:(x0,y0,x1,y1)=>coverBlocksRay(x0,y0,x1,y1),
      corridorWalls:()=>getCorridorWalls(),
      smokeBlocks:(ox,oy,x,y)=>smokeBlocksWithCover(ox,oy,x,y),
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
      fireShot:(i,j)=>fireShot(typeof i==='number'?G.agents[i]:i,typeof j==='number'?G.agents[j]:j),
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
        a.drag=null;a.draggedBy=null;a.redT=0;a.rushT=0;a.pipeRushT=0;a.stunT=0;a._dragSnd=0;a._dragAiT=0;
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
      setCollisionDebug:on=>{setCollisionDebug(!!on);return COLLISION_DEBUG;},
      collisionDebug:()=>COLLISION_DEBUG,
      setMode:m=>{if(global.SKModes&&global.SKModes.has&&global.SKModes.has(m))GAME_MODE=m;else GAME_MODE=(m==='trio')?'trio':(m==='classic')?'classic':(m==='brawl'?'brawl':(m==='bio'?'bio':'control'));_enforceMapSupportsMode(GAME_MODE);return GAME_MODE;},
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
        return f?_ensureRender().botLabelText(f,kind==='secbot'?!!G.secbotDead:!!G.medbotDead):null;},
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
           迈步在 aiReportApproach）。探针只调前者的话，AI 永远走不到 2.4 米内，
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
      counterfactualReach:(a,b,dt)=>_ensureMeeting().counterfactualReach(a,b,dt),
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
      medbotStun:()=>global.SKBots.CONST.MEDBOT_REVIVE_STUN,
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
      quickBuy:kind=>quickBuyWeaponEcon(kind),
      setFpsEnabled:v=>{
        const want=!!v;
        if(want){
          let allow=PERF_URL;
          const setDlg=document.getElementById('settings');
          const userInSettings=!!(setDlg&&!setDlg.classList.contains('hide'));
          if(userInSettings)allow=true;
          if(!allow){
            try{
              if(localStorage.getItem(FPS_KEY)==='1')allow=true;
            }catch(_){}
          }
          FPS.on=!TEST&&allow;
          if(userInSettings){
            try{
              localStorage.setItem(FPS_KEY,FPS.on?'1':'0');
              localStorage.setItem('sk_fps',FPS.on?'1':'0');
            }catch(_){}
          }else if(!FPS.on){
            const _fpsChk=document.getElementById('set-fps');
            const _fpsVal=document.getElementById('set-fps-v');
            if(_fpsChk)_fpsChk.checked=false;
            if(_fpsVal)_fpsVal.textContent='关';
          }
        }else{
          FPS.on=false;
          try{
            localStorage.setItem(FPS_KEY,'0');
            localStorage.setItem('sk_fps','0');
          }catch(_){}
        }
        const e=FPS.el||document.getElementById('fps-hud');
        if(e)e.style.display=FPS.on?'block':'none';
      },
      getFpsEnabled:()=>!!FPS.on,
      setFpsCap:v=>{
        const n=Number(v)|0;
        FPS_CAP=[0,30,60,90,120,144].includes(n)?n:0;
        lastDrawTs=0;
        FPS.w0=0;FPS.n=0;FPS.paint=0;FPS.worst=0;FPS.lost=0;FPS.lastTs=0;
      },
      getFpsCap:()=>FPS_CAP,
      setSpectDev:v=>{ if(G){ G.spectDev=!!v; syncDevUi(); } },
      setControlMode:v=>{
        const next=(v==='wasd')?'wasd':'click';
        CONTROL_MODE=next;
        clearWasd();
        if(G&&G.me&&next==='click'){G.me._wasdMoving=false;}
      },
      getSpectDev:()=>G?G.spectDev!==false:true,
      setTutorialRole:isAlien=>{
        if(!G||!G.tutorialMode||!G.me)return;
        G.me.alien=!!isAlien;
        G.me.knife=isAlien?1:0;
        G.me.knifeCD=0;
        G.me.sabUsed=false;
        if(stage>=1&&stage<=7){
          const fnPad=(stage===7)?8.5:4.5;
          const tt=G.tutTarget||{x:me.x,y:me.y,label:'训练'};
          const route=[[me.x,me.y]].concat(astar(me.x,me.y,tt.x,tt.y)||[[tt.x,tt.y]]);
          let x0=me.x,y0=me.y,x1=me.x,y1=me.y;
          for(const pt of route){
            if(pt[0]<x0)x0=pt[0];if(pt[0]>x1)x1=pt[0];
            if(pt[1]<y0)y0=pt[1];if(pt[1]>y1)y1=pt[1];
          }
          G.tutFence={
            x0:x0-fnPad,
            y0:y0-fnPad,
            x1:x1+fnPad,
            y1:y1+fnPad,
          };
          banner('训练 '+stage+'/7 · '+tt.label,3.6);
        }else{
          G.tutFence=null;
        }
        syncHud();
        toast(isAlien?('已切换为内鬼：可试出刀 ['+kAtk()+'] / 钻管道 ['+kUse()+'] / 破坏 ['+kSab()+']'):'已切换为人类');
      },
      prepTutorialStage:(stage,fromNext)=>{
        if(!G||!G.tutorialMode||!G.me)return;
        const me=G.me;
        G.tutStage=stage|0;
        G.tutorialChase=false;
        G.tutHitWait=0;G.tutDetainWait=null;
        G.tutPipeRooms=null;
        G.tutLockedDoors=null;
        G.tutOpenRooms={bridge:1,transit:1,med:1,armory:1,fun:1,cam:1};
        me.doing=0;me._doing=null;me.stunT=0;me.rushT=0;me.redT=0;me.pipeRushT=0;me._pipeCD=0;
        me.detained=false;me.detainedT=0;me.act=null;
        G.secCatch=null;G.pendingCrime=null;G.secbotT=0;
        me.tasks=[];me.tIdx=0;
        if(G.drag!=null)releaseDrag();
        const pool=G.agents.filter(a=>a!==me).slice(0,4);
        const n1=pool[0],n2=pool[1],n3=pool[2],n4=pool[3];
        const resetNpc=(a,alive,downed,alien,x,y)=>{
          if(!a)return;
          a.alive=alive;a.downed=!!downed;a.alien=!!alien;a.exiled=false;
          a.draggedBy=null;a.drag=null;a.searched=false;a.reported=false;
          a.sabUsed=false;a.bodyGone=false;
          a.knife=alien?1:0;a.knifeCD=0;a.medkit=0;a.bullet=0;a.qual=0;
          a.path=null;a.moving=false;a._tutMove=null;
          a.x=x;a.y=y;
          if(!alive){a.deathCause='knife';a.deathAt=NIGHT;a.deathX=x;a.deathY=y;a.bodyX=x;a.bodyY=y;a.deathRoom=roomIdAt(x,y);}
          else{a.deathCause=null;a.deathAt=0;if(downed){a.downX=x;a.downY=y;a.downRoom=roomIdAt(x,y);}}
        };
        const parkRest=(used)=>{
          for(const a of pool){
            if(used.includes(a))continue;
            a.alive=false;a.exiled=true;a.bodyGone=true;a.deathCause='vote';a.downed=false;a.draggedBy=null;a._tutMove=null;
          }
        };
        const medR=roomByTag('med'),armR=roomByTag('armory'),
              camR=roomByTag('cam'),brR=roomByTag('bridge');
        const centerOf=r=>r?nearestFree(r.rect[0]+r.rect[2]/2,r.rect[1]+r.rect[3]/2):[me.x,me.y];
        const firstPt=(rid,kind)=>{
          let idx=M.points.findIndex(p=>p.room===rid&&(!kind||p.kind===kind));
          if(idx<0)idx=M.points.findIndex(p=>p.room===rid);
          return idx;
        };
        const allPts=(rid)=>M.points.map((p,i)=>p.room===rid?i:-1).filter(i=>i>=0);
        if(stage<=0){G.tutTarget=null;G.tutOpenRooms=null;return;}
        if(G.tutorialTrack==='alien'){
          me.alien=true;
          if(stage===1){
            G.tutOpenRooms={bridge:1,warehouse:1};
            G.tutLockedDoors=null;
            G.tutPipeRooms={engine:1};
            G.tutUsedPipe1=false;G.tutEnteredWh=false;G.tutKilledWh=false;G.tutPreyCorner=false;G.tutStage1T=0;
            me.knife=1;me.knifeCD=0;me._pipeCD=0;me.sabUsed=false;
            if(fromNext){me.x=36.8;me.y=18;me.path=null;}
            resetNpc(n1,true,false,false,38,8.5);
            resetNpc(n2,true,false,false,41,9);
            resetNpc(n3,true,false,false,60,11);
            resetNpc(n4,true,false,false,43,11);
            parkRest([n1,n2,n3,n4]);
            G.tutTarget={x:38,y:8.5,noRing:true,label:'等 3 名船员陆续走出两侧通道后，追杀目标并钻管道'};
          }else if(stage===2){
            G.tutOpenRooms={engine:1};
            me.knife=0;me.knifeCD=45;me.sabUsed=false;
            if(fromNext){me.x=12.2;me.y=57.2;me.path=null;}
            parkRest([]);
            const ep=centerOf(roomByTag('engine'));
            G.tutTarget={x:ep[0],y:ep[1],label:'引擎内刀在冷却：按 [Z] 触发舱室破坏'};
          }else if(stage===3){
            G.tutOpenRooms={engine:1,ecosys:1};
            G.tutFakeDone=false;me._fakeCD=0;
            if(fromNext){me.x=25;me.y=53;me.path=null;}
            const eps=allPts('ecosys');
            if(eps.length){me.tasks=eps;me.tIdx=0;}
            const ep=eps.length?M.points[eps[0]]:{x:34,y:55};
            resetNpc(n1,true,false,false,28,52);
            resetNpc(n2,true,false,false,38,52);
            resetNpc(n3,true,false,false,30,58);
            resetNpc(n4,true,false,false,40,57);
            parkRest([n1,n2,n3,n4]);
            G.tutTarget={x:ep.x,y:ep.y,label:'生态舱：人多眼杂，站在任务点按 [E] 假装做任务'};
          }else if(stage===4){
            G.tutOpenRooms={ecosys:1,power:1};
            G.powerFixed=true;G.lightState=1;refreshLight();
            G.tutHidBody=false;G.tutPowerDelay=0;
            if(fromNext){me.x=54.5;me.y=54;me.path=null;}
            resetNpc(n1,true,false,false,45,54);
            resetNpc(n2,true,false,false,42,55);
            resetNpc(n3,false,false,false,58,53);
            parkRest([n1,n2,n3]);
            const br=M.facility.find(f=>f.kind==='breaker');
            G.tutTarget=br?{x:br.x,y:br.y,label:'配电室：先 [E] 拉闸断电，再 [X] 拖尸藏入暗角'}:{x:59,y:51,label:'配电室拉闸断电并藏尸'};
          }else if(stage===5){
            G.tutOpenRooms={ecosys:1,power:1,med:1};
            G.tutLockedDoors={'c6:med':1};
            G.tutLeftPower=false;G.tutBreakerRestored=false;
            if(fromNext){me.x=54.5;me.y=54;me.path=null;}
            resetNpc(n2,true,false,false,47,54);
            resetNpc(n4,false,false,false,36,72);n4.qual=1;n4.medkit=1;
            parkRest([n2,n4]);
            G.tutTarget={x:36,y:72,label:'离开配电室走向医疗间走廊，[C] 搜尸并拾取零星物资'};
          }else if(stage===6){
            G.tutOpenRooms={ecosys:1,med:1,transit:1};
            G.tutLockedDoors={'c2:bridge':1,'c2:transit':1};
            G.tutPipeRooms={bridge:1};
            G.medbotDead=false;G.medbotLeft=2;G.medbotCD=0;G.medbotT=0;G.botHp.medbot=1;
            G.tutAlien6T=20;G.tutDraggedOut=false;G.tutAlienEscT=0;
            if(fromNext){me.x=64.5;me.y=84;me.path=null;}
            resetNpc(n1,true,true,false,76,84);
            parkRest([n1]);
            G.tutTarget={x:76,y:84,label:'限时把伤员拖离医疗无人机，再钻医疗间管道回会议室'};
          }
        }else if(G.tutorialTrack==='alien_medbot'){
          G.tutOpenRooms={med:1};
          me.alien=true;me.knife=1;me.knifeCD=0;me.x=68;me.y=84;me.path=null;
          G.medbotDead=false;G.medbotLeft=2;G.medbotCD=0;G.medbotT=0;G.botHp.medbot=1;
          if(!G.bots)resetBots();
          if(G.bots&&G.bots.medbot){G.bots.medbot.x=75;G.bots.medbot.y=84;G.bots.medbot.path=null;}
          parkRest([]);
          G.tutTarget={x:75,y:84,noRing:true,label:'靠近医疗无人机按 [Q] 刀掉它'};
        }else if(G.tutorialTrack==='alien_secbot'){
          G.tutOpenRooms={armory:1};
          me.detained=false;me.detainedT=0;me.x=97;me.y=71;me.path=null;
          G.secbotDead=false;G.secbotUses=0;G.secbotT=0;G.secCatch=null;G.pendingCrime=null;G.botHp.secbot=1;
          G.tutSecCheckT=0;G.tutSecStage1Ok=false;G.tutSecStage2Ok=false;
          if(!G.bots)resetBots();
          if(G.bots&&G.bots.secbot){G.bots.secbot.x=105.5;G.bots.secbot.y=69.4;G.bots.secbot.ang=0;G.bots.secbot.path=null;}
          if(stage===1){
            me.alien=true;me.knife=1;me.knifeCD=0;me.bullet=0;
            resetNpc(n1,true,false,false,101,74);
            parkRest([n1]);
            G.tutTarget={x:101,y:74,noRing:true,label:'避开保安视野，用刀 [Q] 击倒游荡船员'};
          }else if(stage===2){
            me.alien=true;me.knife=0;me.knifeCD=0;me.bullet=1;
            resetNpc(n2,true,false,false,106,74);
            parkRest([n2]);
            G.tutTarget={x:106,y:74,noRing:true,label:'避开保安视野，用枪 [空格] 击倒游荡船员'};
          }else{
            me.alien=true;me.knife=1;me.knifeCD=0;me.bullet=0;
            parkRest([]);
            G.tutTarget={x:105.5,y:69.4,noRing:true,label:'绕后避开扇形视野，按 [Q] 刀掉保安机器人'};
          }
        }else if(G.tutorialTrack==='self_revive'){
          me.alien=false;me.knife=0;
          G.medbotLeft=0;G.medbotCD=0;G.medbotT=0;
          if(stage===1){
            G.tutOpenRooms={med:1};
            G.supplyCD.med=0;me.qual=1;me.medkit=0;me.downed=false;me.x=75;me.y=84;me.path=null;
            parkRest([]);
            const ms=M.facility.find(f=>f.kind==='supply'&&f.item==='med');
            G.tutTarget=ms?{x:ms.x,y:ms.y,label:'医疗间用申请单 [E] 领取医疗包'}:{x:82.4,y:83.8,label:'领取医疗包'};
          }else if(stage===2){
            G.tutOpenRooms={med:1,transit:1};
            G.tutSelfRevHit=false;me.medkit=Math.max(me.medkit|0,1);me.downed=false;me.draggedBy=null;me.x=75;me.y=84;me.path=null;
            resetNpc(n1,true,false,true,78,79);n1.knife=1;n1.knifeCD=0;
            resetNpc(n2,true,false,false,78,58);
            parkRest([n1,n2]);
            G.tutTarget=null;
          }else if(stage===3){
            G.tutOpenRooms={med:1};
            parkRest([]);
            G.tutTarget=null;
          }
        }else if(G.tutorialTrack==='ghost'){
          G.tutOpenRooms={bridge:1,transit:1,med:1,ecosys:1};
          G.fogOn=false;me.alive=false;me.ghost=true;me.downed=false;
          if(stage===1){
            me.alien=false;me.ghostPts=0;me.x=53;me.y=33;me.path=null;
            const tps=allPts('transit');
            if(tps.length){me.tasks=tps;me.tIdx=0;}
            parkRest([]);
            const tp=tps.length?M.points[tps[0]]:{x:76.7,y:57.2};
            G.tutTarget={x:tp.x,y:tp.y,label:'人类幽灵：直接穿墙飞往食堂按 [E] 修任务（1 分）'};
          }else if(stage===2){
            me.alien=true;G.alienGhostSabUsed=false;me.tasks=[];me.tIdx=0;
            parkRest([]);
            G.tutTarget=null;
          }
        }else{
          me.alien=false;me.knife=0;
          if(stage===1){
            G.tutOpenRooms={bridge:1};
            me.qualPending=Math.max(me.qualPending|0,1);
            parkRest([]);
            const q=roundTableClaimSpot();
            G.tutTarget=q?{x:q.x,y:q.y,label:'中央会议室圆桌按 [E] 领初始申请单'}:null;
          }else if(stage===2){
            G.tutOpenRooms={bridge:1,transit:1};
            if(fromNext){me.x=78;me.y=56;me.path=null;}
            const tps=allPts('transit');
            if(tps.length){me.tasks=tps;me.tIdx=0;}
            const tp=tps.length?M.points[tps[0]]:{x:79,y:59};
            parkRest([]);
            G.tutTarget={x:tp.x,y:tp.y,label:'前往食堂 · 按 [E] 完成普通维修任务'};
          }else if(stage===3){
            G.tutOpenRooms={bridge:1,transit:1,med:1};
            G.tutLockedDoors={'c11:armory':1,'c6:med':1};
            G.medbotDead=false;G.medbotLeft=1;G.medbotCD=0;G.medbotT=0;G.stats.medbotRevives=0;G.tutSearched3=false;
            if(!G.bots)resetBots();
            if(G.bots&&G.bots.medbot){G.bots.medbot.x=73;G.bots.medbot.y=84;G.bots.medbot.path=null;}
            if(fromNext){me.x=78;me.y=72;me.path=null;}
            resetNpc(n1,true,true,false,78,76.2);n1.qual=1;
            parkRest([n1]);
            G.tutTarget={x:78,y:76.2,label:'医疗间门口：[C] 搜尸领单 → [X] 拖入医疗间交无人机救援'};
          }else if(stage===4){
            G.tutOpenRooms={transit:1,med:1,armory:1};
            G.tutLockedDoors={'c11:armory':1,'c6:med':1};
            G.supplyCD.med=0;me.qual=Math.max(me.qual|0,1);G.stats.medkitRevives=0;
            if(fromNext){me.x=80;me.y=84;me.path=null;}
            resetNpc(n2,true,true,false,89.5,77);n2.searched=true;
            parkRest([n2]);
            const ms=M.facility.find(f=>f.kind==='supply'&&f.item==='med');
            G.tutTarget=ms?{x:ms.x,y:ms.y,label:'医疗间用申请单换医疗包 → 去军械库上方走廊 [F] 救人'}:{x:89.5,y:77,label:'去走廊救人'};
          }else if(stage===5){
            G.tutOpenRooms={med:1,armory:1};
            G.supplyCD.ammo=0;me.qual=Math.max(me.qual|0,1);
            if(fromNext){me.x=97;me.y=71;me.path=null;}
            resetNpc(n3,true,false,true,103.5,68.0);n3.knife=0;
            parkRest([n3]);
            const as=M.facility.find(f=>f.kind==='supply'&&f.item==='ammo');
            G.tutTarget=as?{x:as.x,y:as.y,label:'军械库用申请单换子弹 → [空格] 射杀开阔地内鬼靶子'}:{x:103.5,y:68.0,label:'军械库射杀目标'};
          }else if(stage===6){
            G.tutOpenRooms={armory:1,fun:1};
            G.tutorialChase=true;G.tutChaseT=0;
            if(fromNext){me.x=103;me.y=60.2;me.path=null;}
            resetNpc(n4,true,false,true,109,53);n4.knife=1;n4.knifeCD=0;
            parkRest([n4]);
            G.tutTarget=null;
          }else if(stage===7){
            G.tutOpenRooms={fun:1,cam:1};
            G.tutLockedDoors={'c3:cam':1};
            G.dmg=G.dmg.filter(d=>d.room!=='cam');
            G.tutEnteredCam=false;G.tutFixedCam=false;G.tutTaskCam=false;G.tutSawCam=false;
            G.tutCamKillerInBridge=false;G.tutCamPatrolDir=false;
            if(fromNext){me.x=104;me.y=42;me.path=null;}
            const ci=firstPt('cam','hard');
            if(ci>=0){me.tasks=[ci];me.tIdx=0;}
            resetNpc(n4,true,false,true,103.5,32);n4.knife=0;n4.sabUsed=false;
            parkRest([n4]);
            const cp=centerOf(camR);
            G.tutTarget={x:cp[0],y:cp[1],label:'进入监控室：修故障 → 高难任务 → 看监控台'};
          }else if(stage===8){
            G.tutOpenRooms={cam:1,bridge:1};
            G.tutMeetDone=false;
            if(fromNext){me.x=99;me.y=32;me.path=null;}
            resetNpc(n3,false,false,false,85,32);
            parkRest([n3]);
            G.tutTarget={x:n3.x,y:n3.y,label:'前往走廊尸体旁按 [R] 报告并完成会议'};
          }
        }
        saveTutCheckpoint();
        if(G.tutTarget)banner('训练 '+(G.tutorialTrack==='alien'?'内鬼 ':'人类 ')+stage+' · '+G.tutTarget.label,3.6);
        syncHud();
      },
      togglePauseGame:()=>{ if(G&&!G.over&&!G.meet&&!G.inspect) togglePause(); },
      isPaused:()=>!!(G&&G.paused),
      playSfx:n=>{ const f=SND[n]; if(typeof f==='function'){try{f(0.8);}catch(e){}} }
    });
    resize();newGame();syncHud();G.aimX=G.me.x+1;G.aimY=G.me.y;
    rafId=requestAnimationFrame(loop);
    return function(){
      DEAD=true;
      cancelAnimationFrame(rafId);
      clearMeetingTimer();
      stopChatter();
      for(let i=0;i<_winListeners.length;i++){
        const it=_winListeners[i];
        it[0].removeEventListener(it[1],it[2],it[3]);
      }
      _winListeners.length=0;
      if(FPS.el&&FPS.el.parentNode)FPS.el.parentNode.removeChild(FPS.el);
      FPS.el=null;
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

  global.SKV3 = { start: start, stop: stop, isOpen: function () { return booted; }, setBrawlDur: function (d) { BRAWL_DUR_WANT = Number(d) || 0; return BRAWL_DUR_WANT; }, setBrawlFog: function (f) { const n=(f===true)?1:parseInt(f,10); BRAWL_FOG_WANT = (n===1||n===2)?n:0; return BRAWL_FOG_WANT; }, setTeamSize: function (n) { const ts = (parseInt(n, 10) === 5 || parseInt(n, 10) === 6 || parseInt(n, 10) === 7) ? parseInt(n, 10) : 7; if (MODE_OPTS_WANT && typeof MODE_OPTS_WANT === 'object') MODE_OPTS_WANT.teamSize = ts; else MODE_OPTS_WANT = { teamSize: ts }; return ts; } };
})(window);

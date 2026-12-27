/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 小游戏
 * truth     : js/t2/minigame.js#SKMiniGame
 * verify    : 全量门禁（?test 自动解题）/ 真实试玩
 * flag      : F
 * note      : 2026-11-05 接入：站桩动作改为遮罩小游戏；高难 8 型各一、普通按舱室归类
 * ============================================================== */
/* 小游戏
   -------------------------------------------------------------
   高难 8 个任务点各占一个独立玩法；普通 18 个按舱室与名称归类复用。
   玩法原型与 tools/minigame-preview.html 同源（那边是设计台，这里是运行时）。
   设计约束（用户 2026-11-05 裁定）：
     · UI 遮罩盖住大半屏幕 → 做任务时看不见有人走近（attention='ui'）
     · **没有限时**：计时只是「保底」——到点自动算完成，不是"完不成就清零"
     · 中断（Esc / 点中断）→ 进度清零，必须重做
     · 样式令牌与 js/ui/templates.js 一致（#12161E / #2A3240 / #DDE3EC / #F0C674）
     · 目标时长（普通玩家）：普通 4~6s、高难 8~10s、电路维修 9~12s
   本文件不读对局状态、不写任何分数；完成/中断通过回调交回 game.js。 */
(function (global) {
  'use strict';

  /* 26 个任务点 → 独立配置（2026-11-06 用户裁定：普通任务也单独定制）。
     底层仍是可复用的交互原型，但每个任务有自己的步数 / 符号 / 颜色 / 规则参数 / 提示，
     不再只是"按舱室归类复用"。高难 8 个保持 2.5D 的独特玩法；
     普通任务从 10 型里选最贴任务语义的一型，并给出独立配置。 */
  /* 26 个任务全部是「一张贴图 + 若干热点 + 一个动词」。
     没有记忆型玩法：顺序点按的编号直接画在图上（.pord 徽章），不靠记。
     难度只靠「简单动作 × 重复次数」，不收窄窗口、不藏线索（R4.5）。 */
  const TASKS = {
    /* ---- 电力 · 电闸柜与涡轮 ---- */
    '引擎组同步': { k:'plate', plate:'engine-sync', verb:'turn', use:'turbine', n:4,
      targetBands:[[120,175],[215,270],[60,115],[185,240]],
      color:'#F5A64A', hint:'转动四组黄铜涡轮盘，将指针停在绿色目标刻度带松手锁定' },
    '温控面板': { k:'plate', plate:'thermal-coils', verb:'turn', use:'dial', n:1,
      targetBands:[[115,185]],
      color:'#3DC7F2', hint:'转动左侧重型调温转盘，将右侧温度指针稳在绿色恒温区锁定' },
    '消毒循环': { k:'plate', plate:'sterilize-chamber', verb:'turn', use:'valve', n:4, seq:true,
      targetBands:[[110,170],[190,250],[80,140],[200,260]],
      color:'#00E5B0', hint:'按 1→2→3→4 顺序转动紫外消毒手轮，停在绿色刻度带松手锁定' },

    /* ---- 维修 · 电路板 / 扳手 ---- */
    '电路维修': { k:'plate', plate:'panel-fix-wide', verb:'drag', use:'part', n:4,
      wireDrag:true, wireColors:['#D93829','#2E72D8','#D9A726','#2FA858'], color:'#E0574F',
      hint:'按住左侧红/蓝/黄/绿端子拉出工业电缆，插入右侧对应颜色插座完成接线' },
    '保险盘接线': { k:'wire', n:3, color:'#F0C674',
      hint:'点断口一端再点另一端，直接将配电盘实线断口逐一焊通' },
    '零件车': { k:'plate', plate:'parts-cart', verb:'drag', use:'part', n:3,
      color:'#73A7FF', hint:'将左侧三件机械零件拖入右侧对应凹槽' },
    '变压器换芯': { k:'plate', plate:'transformer-core', verb:'drag', use:'core', n:3, lockClick:true,
      color:'#B07CFF', hint:'将左侧电芯拖入右侧横向卡槽，再点击「锁紧卡爪」完成固定' },
    '外门气密': { k:'plate', plate:'airlock-seal', verb:'turn', use:'bolt', n:3, deg:270,
      color:'#7FD3F0', hint:'按住气闸外门三枚六角气压螺栓绕圈旋紧完成气密锁定' },
    '工作台': { k:'plate', plate:'armory-bench', verb:'turn', use:'bolt', n:3, deg:270,
      color:'#F5A64A', hint:'按住枪械机匣上的三枚六角螺栓绕圈拧紧' },

    /* ---- 生态 · 通风与补液 ---- */
    '氧气循环': { k:'plate', plate:'oxygen-vents', verb:'slide', use:'vent', n:4,
      dirs:['up','up','up','up'], band:[62,82], dwell:0.45, spring:true,
      color:'#57DB70', hint:'高难 · 顶住气压阻力上推四根通风拉杆，在双侧目标刻度间稳住 0.45 秒锁定' },
    '培养罐补液': { k:'plate', plate:'tank-fill', verb:'holdBand', use:'valve', n:3, band:[62,82], dur:2.0,
      color:'#00E5B0', hint:'长按三座培养罐下方注液阀蓄力，待营养液升至绿色刻度带时松手停注' },

    /* ---- 医疗 · 医疗箱 / 无人机 ---- */
    '药柜': { k:'plate', plate:'med-case', verb:'slide', use:'latch', n:3,
      dirs:['up','up','up'], band:[68,88],
      color:'#5AD1C0', hint:'依次向上推起三枚实体金属锁扣，推入顶部目标刻度区间瞬间弹锁' },
    '手术台校准': { k:'plate', plate:'surgery-cal', verb:'drag', use:'probe', n:3, lockClick:true,
      color:'#00E5B0', hint:'将左侧探针拖入右侧同形底座，再点击「锁紧卡爪」完成校准' },
    '餐台清洁': { k:'plate', plate:'galley-clean', verb:'scrub', use:'dish', n:5,
      color:'#F5A64A', hint:'按住抹布在五个餐盘油污上来回擦拭，起泡擦净全部污渍' },
    '配餐台盘点': { k:'plate', plate:'galley-ration', verb:'tapSeq', use:'pack', n:3,
      color:'#F0C674', hint:'按 1→2→3 编号顺序点击左侧真空餐盒完成清点出餐' },

    /* ---- 娱乐 · 全息桌与点唱机 ---- */
    '娱乐桌': { k:'plate', plate:'rec-board', verb:'drag', use:'puck', n:3,
      color:'#E052CC', hint:'将左侧三枚霓虹全息圆盘拖入右侧对应彩环槽位' },
    '点唱机': { k:'plate', plate:'jukebox-panel', verb:'slide', use:'key', n:4,
      dirs:['up','up','up','up'], bands:[[42,60],[68,86],[34,52],[58,76]], dwell:0.2,
      color:'#B07CFF', hint:'将四根实体均衡器推子分别推入各自高度的双侧音准刻度间调音' },

    /* ---- 监控 · 监控墙与操作台 ---- */
    '监控墙重连': { k:'plate', plate:'cam-wall', verb:'turn', use:'channel', n:4,
      targetBands:[[130,190],[210,270],[70,130],[170,230]], staticNoise:true,
      color:'#3DC7F2', hint:'转动四枚调频旋钮至绿色刻度带，消除上方监控屏雪花噪点' },
    '操作台': { k:'plate', plate:'bridge-console', verb:'slide', use:'key', n:5,
      dirs:['down','up','down','down','up'],
      color:'#73A7FF', hint:'按槽位方向依次拨动五路实体金属拨杆，拨到底清脆锁定' },
    '录像归档': { k:'plate', plate:'archive-desk', verb:'hold', use:'tape', n:3, hold:0.75,
      color:'#5AD1C0', hint:'长按三盘监控录像带直至读取进度充满，完成归档备份' },

    /* ---- 军械 · 弹药箱 ---- */
    '弹药清点': { k:'plate', plate:'ammo-load', verb:'slide', use:'round', n:5,
      dirs:['down','down','down','down','down'], band:[8,28], seq:true,
      color:'#F0C674', hint:'按 1→2→3→4→5 顺序逐一向下压至底部目标刻度区间完成装弹' },
    '靶道校准': { k:'plate', plate:'target-lane', verb:'aim', n:4,
      color:'#E0574F', hint:'准星扫进亮带时点击，连中 4 次；脱靶不扣进度' },

    /* ---- 仓储 · 舱门板与货位 ---- */
    '库存盘点': { k:'plate', plate:'inventory-bay', verb:'scan', use:'deck', n:4, stamp:'已入库 ✓',
      color:'#F5A64A', hint:'拖住激光扫描条上下扫过四层条码货架完成库存盘点' },
    '舱压均衡': { k:'plate', plate:'airlock-pressure', verb:'turn', use:'valve', n:4,
      targetBands:[[120,175],[215,270],[60,115],[185,240]],
      color:'#F0C674', hint:'转动四组气闸减压手轮，将对应气压表指针稳在绿色安全区锁定' },
    '货箱封条': { k:'plate', plate:'cargo-seal', verb:'slide', use:'seal', n:4,
      dirs:['down','down','down','down'], band:[8,28], lockClick:true,
      color:'#F0C674', hint:'向下拉动磁力封条卡扣到底部目标刻度，再点击「扣锁」完成封箱' },
    '出库扫描': { k:'plate', plate:'outbound-scan', verb:'scan', use:'tag', n:4, stamp:'已出库 ✓',
      color:'#73A7FF', hint:'按住激光扫描条上下扫过货箱上的四个电子标签完成核验' }
  };

  const BY_LABEL = {};
  for (const k in TASKS) BY_LABEL[k] = TASKS[k].k;
  /* 动作兜底：摸不到具体点位时按动作类型选 */
  const ARCH = {
    fix: 'plate', revive: 'wire',
    task: 'place', search: 'place', qual: 'place', ammo: 'place', med: 'place',
    breaker: 'lever'
  };
  /* 图内任务的通用兜底提示；每个任务自己的提示在 TASKS[label].hint。 */
  const HINT = {
    wire: '点断口这头 → 再点那头，直接把图里的线接回去；接错线不重置',
    place: '零件 → 槽位，形状要对上；放错不重置',
    lever: '按住不放直到充满；松手保持进度',
    animHold: '按住按钮推进动画，进度进入绿色目标区后松手',
    plate: '点按 / 长按 / 拖动贴图上标出的位置；做错不重置，进度不清零'
  };

  const CSS = `
  /* z-index 必须高于 #v3-root（9999），否则遮罩被画在画布下面 ——
     DOM 里 open=true、元素也 visible，但玩家一个字都看不见（2026-11-05 实测）。
     仍低于设置面板（10010）与复盘（10005）：那两层是模态，该压住小游戏。 */
  #mg{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;
    background:#05080D;font-family:system-ui,"Microsoft YaHei",sans-serif}
  #mg.on{display:flex}
  /* 纯净全屏舞台：无磨砂玻璃、无圆角边框，彻底免疫 templates.js / mobile.css 的全局 .card 限宽，16:9 板图 100% 铺满整个视口 */
  #mg .card,html[data-mobile="1"] #mg .card{position:relative;width:100vw !important;height:100vh !important;
    min-width:0 !important;max-width:none !important;max-height:none !important;
    padding:0 !important;margin:0 !important;border:0 !important;border-radius:0 !important;
    background:#05080D;display:block;overflow:hidden !important;color:#DDE3EC;box-shadow:none !important}
  #mg .hd{position:absolute;left:0;right:0;top:0;z-index:6;display:flex;align-items:center;
    gap:10px;padding:8px 14px 10px;border:0;font-size:12.5px;font-weight:600;
    color:#E2E8F0;background:linear-gradient(rgba(5,8,13,.82),rgba(5,8,13,0));
    text-shadow:0 1px 2px rgba(0,0,0,.95);pointer-events:none}
  #mg .hd strong{flex:1 1 auto;color:#E2E8F0;letter-spacing:1.4px;
    border-left:2px solid #D4A959;padding-left:8px;line-height:1.1}
  #mg .hd span{font-size:11px;font-weight:500;color:#94A3B8;font-variant-numeric:tabular-nums}
  #mg .hd #mg-s{color:#D4A959;letter-spacing:.5px}
  #mg .tm{position:static;font-size:11px;color:#94A3B8;font-variant-numeric:tabular-nums;
    text-shadow:0 1px 2px rgba(0,0,0,.95)}
  #mg .bar{position:relative;flex:0 0 64px;height:4px;background:rgba(15,21,29,.88);
    border:1px solid rgba(148,163,184,.28);overflow:hidden;pointer-events:none}
  #mg .bar i{display:block;height:100%;background:#D4A959;width:0;transition:width .16s linear}
  #mg .bd{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;
    align-items:center;gap:12px;padding:0;overflow:hidden}
  #mg .tip{position:absolute;left:0;right:0;bottom:46px;z-index:6;font-size:11.5px;color:#C9D3E1;
    min-height:17px;text-align:center;text-shadow:0 1px 4px #000;pointer-events:none}
  #mg .tip.bad{color:#E08A86}#mg .tip.good{color:#F0C674}
  #mg .ft{position:absolute;left:0;right:0;bottom:0;z-index:6;display:flex;
    justify-content:space-between;align-items:center;padding:8px 14px;border:0;font-size:11px;
    color:#C9D3E0;background:linear-gradient(rgba(5,8,13,0),rgba(5,8,13,.82))}
  #mg button{background:#101722;color:#DDE3EC;border:1px solid rgba(127,211,240,.35);border-radius:2px;
    padding:6px 12px;font-size:12px;font-family:inherit;cursor:pointer}
  #mg button:hover{border-color:#F0C674;color:#F0C674}
  #mg .wire{position:relative;display:flex;justify-content:space-between;gap:40px;width:68%;height:180px}
  #mg .col{display:flex;flex-direction:column;justify-content:space-around}
  #mg .port{width:46px;height:28px;border-radius:6px;border:1px solid #313B4B;background:#0D1117;
    position:relative;cursor:pointer}
  #mg .port::after{content:"";position:absolute;inset:6px 10px;border-radius:2px;background:currentColor}
  #mg .port.sel{border-color:#F0C674}#mg .port.done{opacity:.4;cursor:default}
  #mg .port[data-c="t"]{color:#00E5B0}#mg .port[data-c="a"]{color:#F0C674}
  #mg .port[data-c="r"]{color:#E0574F}#mg .port[data-c="b"]{color:#73A7FF}
  #mg .port[data-c="g"]{color:#B07CFF}#mg .port[data-c="v"]{color:#5AD1C0}
  /* 当前该操作的东西给一圈呼吸光：玩家一眼看到「下一步点哪」 */
  #mg .port.hint,#mg .blk.hint,#mg .slot.hint,#mg .cd.hint{
    box-shadow:0 0 0 2px rgba(240,198,116,.55);animation:mgpulse 1.1s ease-in-out infinite}
  @keyframes mgpulse{0%,100%{box-shadow:0 0 0 2px rgba(240,198,116,.35)}
    50%{box-shadow:0 0 0 3px rgba(240,198,116,.75)}}
  #mg svg.ln{position:absolute;inset:0;pointer-events:none}
  #mg .grid{display:grid;grid-template-columns:repeat(3,56px);grid-template-rows:repeat(2,46px);gap:7px}
  #mg .slot{border:1px dashed #3A4454;border-radius:7px;display:flex;align-items:center;
    justify-content:center;color:#5C6678;font-size:16px;cursor:pointer;position:relative}
  /* 槽位画形状水印：旧版答案藏在 dataset.s 不画出来，玩家只能点错反推（信息缺失≠难度）。 */
  #mg .slot::before{content:attr(data-s);position:absolute;color:#4E5B70;font-size:14px;opacity:.55}
  #mg .slot.sel-hint{border-color:#F0C674;background:rgba(240,198,116,.10)}
  #mg .slot.sel-hint::before{color:#F0C674;opacity:1}
  #mg .slot.filled{border-style:solid;border-color:#4A3C1E;background:rgba(240,198,116,.08);color:#F0C674}
  #mg .slot.filled::before{content:none}
  #mg .slot.decoy::before{color:#8A6A4A}
  #mg .tray{display:flex;gap:7px}
  #mg .blk{width:56px;height:30px;border-radius:7px;border:1px solid #313B4B;background:#0D1117;
    color:#DDE3EC;font-size:15px;cursor:pointer}
  #mg .blk.sel{border-color:#F0C674}#mg .blk.used{opacity:.25;cursor:default}
  #mg .row{display:flex;align-items:center;gap:14px}
  #mg .rail{width:24px;height:min(360px,52vh);border-radius:12px;background:#0D1117;border:1px solid #313B4B;
    position:relative;overflow:hidden}
  #mg .rail i{position:absolute;left:0;right:0;bottom:0;background:#F0C674;height:0}
  #mg .rail .rail-band{position:absolute;left:0;right:0;background:rgba(90,220,160,.32);border-top:2px solid #5ADCA0;border-bottom:2px solid #5ADCA0;pointer-events:none;z-index:2}
  #mg .lever svg{width:126px;height:140px;overflow:visible}
  #mg .lever-stage{position:relative;width:min(360px,68vw);height:min(360px,52vh);border-radius:14px;overflow:hidden;
    border:1px solid #313B4B;background:#0D1117;box-shadow:0 12px 32px rgba(0,0,0,.65)}
  #mg .lever-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
  #mg .lever-arm-img{position:absolute;left:50%;top:18%;width:54%;height:auto;margin-left:-27%;
    transform-origin:50% 82%;transition:transform .05s linear;pointer-events:none;filter:drop-shadow(0 4px 10px rgba(0,0,0,.7))}
  #mg .lever-sheet{position:absolute;inset:0;background-size:800% 400%;background-repeat:no-repeat;display:none}
  #mg .lever-arc{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .12s;
    background:radial-gradient(circle at 50% 62%,rgba(255,200,80,.42),rgba(90,210,255,.16) 45%,transparent 72%)}
  #mg .lever-stage.fire .lever-arc{opacity:1}
  #mg .deduce-box{display:flex;flex-direction:column;align-items:center;gap:14px;padding:18px 22px;
    border-radius:12px;border:1px solid #2A3544;background:rgba(13,18,26,.92);min-width:300px}
  #mg .deduce-clues{display:flex;flex-direction:column;gap:8px;width:100%}
  #mg .deduce-row{padding:8px 14px;border-radius:8px;background:#0A0F16;border:1px solid #1E2836;
    font-size:16px;font-weight:600;color:#DDE3EC;letter-spacing:1px;text-align:center}
  #mg .deduce-row.target{border-color:rgba(240,198,116,.55);color:#F0C674;background:rgba(240,198,116,.08)}
  #mg .deduce-opts{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
  #mg .deduce-btn{min-width:56px;height:42px;border-radius:8px;border:1px solid #3A4658;background:#111924;
    color:#E7EEF8;font-size:17px;font-weight:700;cursor:pointer;transition:transform .1s,border-color .15s}
  #mg .deduce-btn:hover{border-color:#F0C674;transform:translateY(-1px)}
  #mg .deduce-btn.bad{border-color:#E0574F;color:#E08A86}
  #mg .arm{transition:transform .06s linear;transform-origin:63px 116px}
  #mg .spark{opacity:0}#mg .fire .spark{opacity:1}
  /* 图内要素板：两层都引用同一张图，断口是面层的 mask，不是新增线条 */
  #mg .plate-wrap{position:relative;flex:0 0 auto;
    overflow:hidden;background:transparent}
  #mg .plate-svg{display:block;width:100%;height:100%}
  #mg .plate-under{filter:blur(7px) brightness(.34) saturate(.7)}
  #mg .cut-rect{transition:transform .42s cubic-bezier(.2,.8,.2,1)}
  #mg .ember-hit{cursor:pointer}
  @keyframes mghalo{0%{transform:scale(1);opacity:.5}70%{opacity:.12}100%{transform:scale(2.4);opacity:0}}
  #mg .plate-halo{transform-box:fill-box;transform-origin:center;animation:mghalo 1.7s ease-out infinite}
  #mg button.plate-peek,html[data-mobile="1"] #mg button.plate-peek{display:none !important}
  /* 图内任务热点（js/t2/plate-task.js）：点击层盖在贴图上，坐标是百分比；
     洞的收缩交给 .spot-hole 的过渡，原图像素自己长回来 */
  #mg .plate-spots{position:absolute;inset:0}
  #mg .pspot{position:absolute;border-radius:2px;background:transparent;cursor:pointer;
    box-sizing:border-box;transition:background .15s,box-shadow .18s,border-color .18s}
  #mg .pspot.pcircle{border-radius:50%}
  /* 复用飞船地图同源视觉语言（render.js #FF4B3E 信号红脉冲边框）：待交互按键/部件自带呼吸红边提示 */
  @keyframes mgRedPulse{
    0%,100%{border-color:rgba(255,75,62,.36);box-shadow:0 0 6px rgba(255,75,62,.18),inset 0 0 6px rgba(255,75,62,.08)}
    50%{border-color:rgba(255,75,62,.92);box-shadow:0 0 16px rgba(255,75,62,.48),inset 0 0 10px rgba(255,75,62,.20)}
  }
  #mg .pspot:not(.done):not(.idle):not(.pscan-tag):not(.pscrub-spot):not(.paim):not(.pturn):not(.phold-band){
    border:1.5px solid rgba(255,75,62,.68);
    animation:mgRedPulse 1.15s ease-in-out infinite}
  #mg .pspot:not(.done):not(.pturn):not(.phold-band):not(.pscan-tag):not(.pscrub-spot):hover{
    background:rgba(255,75,62,.10);border-color:#FF6B5E;
    box-shadow:0 0 18px rgba(255,75,62,.55),inset 0 0 10px rgba(255,75,62,.22)}
  #mg .pspot.pturn:not(.done):hover,#mg .pspot.phold-band:not(.done):hover{
    background:rgba(240,198,116,.08)}
  #mg .pspot.next:not(.pturn){border:2px solid #FF4B3E;animation:mgRedPulse .75s ease-in-out infinite}
  #mg .pspot.dragging:not(.pturn),#mg .pspot.holding:not(.phold-band){animation:none;border-color:rgba(240,198,116,.88);
    box-shadow:0 0 16px rgba(240,198,116,.38)}
  #mg .pspot.done{pointer-events:none;border-color:transparent !important;box-shadow:none !important;animation:none !important}
  #mg .pspot.phold.inband:not(.phold-band){border-color:#7FB896;box-shadow:0 0 16px rgba(127,184,150,.55)}
  #mg .plate-anim-bg{position:absolute;inset:0;background-repeat:no-repeat;opacity:.28;pointer-events:none;mix-blend-mode:screen}
  @keyframes spotpop{0%{transform:scale(.6);opacity:.95}100%{transform:scale(1.65);opacity:0}}
  @keyframes spotburst{0%{transform:scale(.4);opacity:.7}100%{transform:scale(1.9);opacity:0}}
  #mg .spot-pop,#mg .spot-burst{transform-box:fill-box;transform-origin:center;animation:spotpop .52s ease-out forwards}
  #mg .spot-burst{animation-name:spotburst}
  @keyframes targetspin{to{transform:rotate(360deg)}}
  #mg .ptarget-ring{transform-box:fill-box;transform-origin:center;animation:targetspin 7s linear infinite}
  #mg .spot-hole{transition:transform .42s cubic-bezier(.2,.8,.2,1);
    transform-box:fill-box;transform-origin:center}
  #mg .spot-pop{transform-box:fill-box;transform-origin:center;
    animation:mgpop .52s ease-out forwards}
  @keyframes mgpop{0%{opacity:.9;transform:scale(.55)}100%{opacity:0;transform:scale(1.7)}}
  /* 完成态的图内位移（js/t2/plate-task.js#fxDone）：整块贴图在热点里被搬走 / 旋开 / 压下，
     底下露出的暗图就是空位；不新增图形，只动这张图的一块像素 */
  #mg .plate-moved{pointer-events:none}
  #mg .pmoved image{transition:filter .35s ease}
  #mg .pglow{filter:blur(7px);animation:mgGlow .9s ease-out forwards}
  @keyframes mgGlow{0%{opacity:0}45%{opacity:.5}100%{opacity:.24}}
  /* 去掉每个零件上贴“拖”字的廉价狗皮膏药标签，改为干净的悬停与拖动光边 */
  #mg .pspot.pdrag{cursor:grab;touch-action:none}
  #mg .pspot.pdrag.dragging{cursor:grabbing;z-index:3}
  #mg .pspot.pdrag:not(.done):hover{box-shadow:inset 0 0 0 1.5px rgba(240,198,116,.75)}
  #mg .ptarget.snap{background:rgba(240,198,116,.14);box-shadow:inset 0 0 14px rgba(240,198,116,.38)}
  #mg .drag-guide{stroke-dasharray:6 5;animation:mgguide .8s linear infinite;pointer-events:none}
  @keyframes mgguide{to{stroke-dashoffset:-22}}
  /* V2.0 新增物理交互动词样式：scan 激光扫描 / slide 推杆锁扣 / turn 旋转阀门 / scrub 擦拭清洁 */
  #mg .pscan-bar{position:absolute;left:0;right:0;height:28px;margin-top:-14px;cursor:ns-resize;
    touch-action:none;z-index:5;display:flex;align-items:center;justify-content:center}
  #mg .pscan-beam{position:absolute;left:0;right:0;top:50%;height:3px;margin-top:-1.5px;
    background:linear-gradient(90deg,transparent,#3DC7F2 12%,#9DF4FF 50%,#3DC7F2 88%,transparent);
    box-shadow:0 0 14px #3DC7F2,0 0 28px rgba(61,199,242,.65);pointer-events:none}
  #mg .pscan-grip{position:relative;padding:2px 10px;border-radius:2px;font-size:10px;font-weight:700;
    background:#0A141E;color:#9DF4FF;border:1px solid #3DC7F2;
    box-shadow:0 0 10px rgba(61,199,242,.45);letter-spacing:.5px;user-select:none}
  #mg .pscan-tag{position:absolute;pointer-events:none;box-sizing:border-box;
    border:none;border-radius:2px;transition:background .18s}
  #mg .pscan-tag.scanning{background:rgba(61,199,242,.14)}
  #mg .pscan-tag.done{background:transparent}
  #mg .pscan-prog{position:absolute;left:0;bottom:0;height:4px;background:#3DC7F2;width:0;transition:width .04s linear}
  #mg .pscan-tag.done .pscan-prog{background:#7FB896;width:100%!important;opacity:0}
  #mg .pscan-stamp{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(.7);
    padding:2px 8px;border-radius:2px;font-size:10px;font-weight:800;letter-spacing:.6px;
    background:#0B1612;color:#7FB896;border:1.5px solid #7FB896;opacity:0;
    transition:opacity .2s,transform .2s;white-space:nowrap}
  #mg .pscan-tag.done .pscan-stamp{opacity:1;transform:translate(-50%,-50%) scale(1)}
  #mg .pspot.pslide{cursor:grab;touch-action:none}
  #mg .pspot.pslide.dragging{cursor:grabbing;z-index:4}
  #mg .pslide-hint{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
    padding:2px 7px;border-radius:2px;background:#080E16;border:1px solid var(--mg-accent);
    color:var(--mg-accent);font-size:10px;font-weight:700;pointer-events:none;white-space:nowrap;
    box-shadow:0 2px 8px rgba(0,0,0,.65);transition:opacity .15s}
  #mg .pspot.pslide.dragging .pslide-hint,#mg .pspot.pslide.done .pslide-hint{opacity:0}
  #mg .pdrag-lock-btn{position:absolute;transform:translate(-50%,-50%);z-index:6;
    padding:4px 10px;border-radius:2px;background:#0C141C;color:#F0C674;
    border:1.5px solid #F0C674;font-size:11px;font-weight:700;cursor:pointer;
    box-shadow:0 0 14px rgba(240,198,116,.55);animation:mgpulse .9s ease-in-out infinite}
  #mg .pdrag-lock-btn:hover{background:#1D2A38;color:#FFF2CC;border-color:#FFF2CC}
  #mg .pspot.pturn{cursor:grab;touch-action:none}
  #mg .pspot.pturn.dragging{cursor:grabbing;z-index:4}
  #mg .pturn-deg{position:absolute;left:50%;bottom:-14px;transform:translateX(-50%);
    padding:1px 6px;border-radius:2px;font-size:10px;font-weight:600;white-space:nowrap;
    background:#080E16;color:var(--mg-accent);border:1px solid rgba(127,211,240,.35);pointer-events:none}
  #mg .pspot.pturn.done .pturn-deg{display:none}
  #mg .pscrub-layer{position:absolute;inset:0;cursor:none;touch-action:none;z-index:5;overflow:hidden}
  #mg .pscrub-cloth{position:absolute;left:0;top:0;width:60px;height:60px;margin:-30px 0 0 -30px;
    pointer-events:none;opacity:0;will-change:transform;transition:opacity .12s ease}
  #mg .pscrub-cloth.visible{opacity:1}
  #mg .pscrub-cloth.rubbing svg{filter:drop-shadow(0 0 10px rgba(240,198,116,.65))}
  @keyframes bubblepop{0%{transform:scale(.4);opacity:.9}100%{transform:scale(1.6) translateY(-10px);opacity:0}}
  #mg .scrub-bubble{transform-box:fill-box;transform-origin:center;animation:bubblepop .48s ease-out forwards}
  @keyframes airflow{0%{stroke-dashoffset:24;opacity:.25}50%{opacity:.95}100%{stroke-dashoffset:0;opacity:.25}}
  #mg .vent-air{stroke-dasharray:8 6;animation:airflow .7s linear infinite;pointer-events:none}
  #mg .pspot.idle{pointer-events:none;opacity:.32}
  #mg .pspot.holding{background:rgba(240,198,116,.16)}
  #mg .pord{position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:2px;
    background:#0A0E14;color:var(--mg-accent);font-size:11px;font-weight:800;font-style:normal;
    line-height:20px;text-align:center;pointer-events:none;border:1.5px solid var(--mg-accent)}
  #mg .pspot.next .pord{background:#F0C674;color:#0A0E14;border-color:#FFF2CC;box-shadow:0 0 10px rgba(240,198,116,.7)}
  #mg .ptarget{position:absolute;border-radius:2px;border:none;
    opacity:1;pointer-events:none;box-sizing:border-box}
  #mg .pfill,#mg .pband{pointer-events:none}
  #mg .pspot.shake{animation:mgshake .28s ease-in-out}
  @keyframes mgshake{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
  #mg .pspot.paim{cursor:crosshair;border-top:1.5px solid rgba(220,235,250,.35);border-bottom:1.5px solid rgba(220,235,250,.35)}
  #mg .paim-band{position:absolute;top:0;bottom:0;background:rgba(240,198,116,.18);
    border-left:2px solid var(--mg-accent);border-right:2px solid var(--mg-accent);pointer-events:none;transition:background .08s}
  #mg .pspot.paim.inband .paim-band{background:rgba(240,198,116,.34);border-color:#FFF2CC}
  #mg .paim-mk{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1.5px;
    background:#FF4B3E;box-shadow:0 0 10px rgba(255,75,62,.85);pointer-events:none}
  #mg .pspot.paim.inband .paim-mk{background:#FFF2CC;box-shadow:0 0 14px #F0C674}
  #mg .pspot.paim.hit{background:rgba(240,198,116,.24)}
  /* 顶栏铭牌与机械刻槽保持统一冷灰+哑光琥珀，不随任务色染绿/发光 */
  #mg{--mg-accent:#D4A959}
  #mg.near-done .bar i{background:#E2BE74}
  #mg.done-surge .bar i{background:#7FB896}
  #mg .tip.good{color:#E2BE74}
  #mg button:hover{border-color:#D4A959;color:#E2BE74}
  `;

  let node = null, api = null;

  function ensure() {
    if (node) return node;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    node = document.createElement('div');
    node.id = 'mg';
    node.innerHTML =
      '<div class="card"><div class="hd"><strong id="mg-t">小游戏</strong>' +
      '<span id="mg-s">—</span><div class="bar"><i id="mg-p"></i></div><span class="tm" id="mg-tm">—</span></div>' +
      '<div class="bd" id="mg-b"></div>' +
      '<div class="ft"><span id="mg-f">—</span><button id="mg-a">中断（进度清零）</button></div></div>';
    /* 2026-11-06 补：这个按钮此前只有样子、没有绑定，点它不会中断。
       与 Esc 走同一条口径：不结算、进度清零、回调交回 game.js。 */
    node.querySelector('#mg-a').addEventListener('click', function () {
      if (!api || api.done) return;
      const cancel = api.onCancel;
      close();
      if (cancel) cancel();
    });
    document.body.appendChild(node);
    return node;
  }

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffled(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function tip(txt, bad) {
    const h = node && node.querySelector('.tip');
    if (!h) return;
    h.textContent = txt;
    h.className = 'tip' + (bad === true ? ' bad' : bad === 'good' ? ' good' : '');
  }

  function close() {
    if (api && !api.done) (global.__SK_CLOSE = global.__SK_CLOSE || []).push(new Error().stack);
    if (api) {
      api.done = true;
      if (api.raf) cancelAnimationFrame(api.raf);
      if (api.anim) cancelAnimationFrame(api.anim);
      if (api.cleanups && api.cleanups.length) {
        api.cleanups.forEach(function (fn) { try { fn(); } catch (_) {} });
        api.cleanups.length = 0;
      }
    }
    api = null;
    if (node) node.classList.remove('on', 'near-done', 'done-surge');
  }

  function settle(ok, msg) {
    if (!api || api.done) return;
    if (ok && api.need > 0 && (api.have || 0) < api.need) {
      (global.__SK_PREMATURE = global.__SK_PREMATURE || []).push(msg + "\n" + new Error().stack);
    }
    api.done = true;
    if (api.raf) cancelAnimationFrame(api.raf);
    if (api.anim) cancelAnimationFrame(api.anim);
    api.raf = api.anim = 0;
    const mine = api, cb = ok ? api.onDone : api.onCancel;
    tip(msg, ok ? 'good' : true);
    if (ok && node) node.classList.add('done-surge');
    const fire = function () {
      if (mine.fired) return;
      mine.fired = true;
      if (cb) cb();
    };
    if (!ok) {
      fire();
      const b = el('button', null, '关闭');
      b.style.marginTop = '8px';
      b.onclick = function () { close(); };
      node.querySelector('#mg-b').appendChild(b);
      return;
    }
    setTimeout(function () { if (api === mine) close(); fire(); }, 700);
  }

  /* 保底计时：到点自动完成（不是限时清零，防止手慢或卡住无法结算）。 */
  function tick() {
    if (!api || api.done) return;
    const el2 = (performance.now() - api.t0) / 1000;
    const left = api.limit - el2;
    if (left <= 0) {
      node.querySelector('#mg-tm').textContent = '保底完成';
      node.querySelector('#mg-p').style.width = '100%';
      if (api.need > 0) setProg(api.need, api.need);
      settle(true, '保底时间到 · 自动完成');
      return;
    }
    node.querySelector('#mg-tm').textContent = '保底 ' + Math.ceil(left) + 's';
    api.raf = requestAnimationFrame(tick);
  }
  /* 步骤进度：让玩家随时知道「还差几步」。total 由各玩法自己定。 */
  function setProg(done, total, msg) {
    if (!api) return;
    api.have = done; api.need = total;
    const s = node && node.querySelector('#mg-s');
    if (s) s.textContent = total ? (Math.min(done, total) + ' / ' + total) : '—';
    const pBar = node && node.querySelector('#mg-p');
    if (pBar && total > 0) pBar.style.width = Math.min(100, (done / total) * 100).toFixed(1) + '%';
    if (node) node.classList.toggle('near-done', total > 0 && done > 0 && (done / total >= 0.72 || done >= total - 1));
    if (msg) tip(msg);
  }
  /* 难度档：normal / hard / circuit（电路维修单独一档） */
  function tierN(normal, hard, circuit) {
    const t = api && api.tier;
    return t === 'circuit' ? (circuit == null ? hard : circuit) : t === 'hard' ? hard : normal;
  }
  /* 当前任务的独立配置；没有配置时回退到旧默认值。 */
  function cfg(key, def) {
    return api && api.cfg && api.cfg[key] != null ? api.cfg[key] : def;
  }
  /* 给「下一步该动的东西」加高亮；传 null 清空 */
  function hintEl(e, on) {
    if (!e) return;
    if (on) e.classList.add('hint'); else e.classList.remove('hint');
  }

  /* ---------- 接线 · 图内要素（2026-11-06 落实） ----------
     用户口径：「不要在图外面再画四根新线，要直接操控生成图里的电线」。
     板描述唯一真源在 js/data/plates.js：path / cut 都是图片像素坐标，
     path 只用于接通瞬间的一道电流脉冲，断口靠 mask 挖掉原图中段，
     接通时遮罩合拢、原图像素自己长回来 —— 全程不新增任何一根线。
     没有加载板数据时回退到旧的「两端端口 + SVG 连线」，保证 file:// 降级可玩。 */
  function buildWire(bd) {
    const P = global.SKPlates;
    const plate = P && (P.forLabel(api.label) || P.defaultPlate());
    if (plate && plate.wires && plate.wires.length) { buildPlate(bd, plate); return; }
    buildWireClassic(bd);
  }

  function buildPlate(bd, plate) {
    const NS = 'http://www.w3.org/2000/svg';
    const [W, H] = plate.size;
    const crop = plate.crop || [0, 0, W, H];
    const CW = plate.cut.w, CH = plate.cut.h;
    const ER = plate.ember.r, HIT = plate.ember.hit;
    /* 难度档只决定「启用几处断口」，不改动板数据：普通 2 / 高难 3 / 电路 5 */
    const pick = shuffled(plate.wires.map(function (_, i) { return i; }))
      .slice(0, Math.max(1, Math.min(plate.wires.length, cfg('n', tierN(2, 3, 5)))));
    const wires = pick.map(function (i) { return plate.wires[i]; });
    const state = wires.map(function () { return { held: -1, done: false }; });
    let heldWire = -1;
    /* 分组重接机制保留给以后要用「重复次数」抬难度的板；电路维修已改成 5 处真实断口，
       cfg.rounds 缺省为 1，不再走复位重接。 */
    const ROUNDS = Math.max(1, cfg('rounds', 1));
    let round = 1;

    function s(tag, attrs) {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      return e;
    }
    function endsOf(w) {
      const a = w.cut.angle * Math.PI / 180;
      const dx = Math.cos(a), dy = Math.sin(a), d = CH / 2 + 2.5;
      return [[w.cut.x - dx * d, w.cut.y - dy * d],
              [w.cut.x + dx * d, w.cut.y + dy * d]];
    }

    const wrap = el('div', 'plate-wrap');
    /* 与 plate-task 同一口径：整块板图完整装进屏幕（contain），上下让出 HUD 浮层高度。
       cover 会把 crop 放大推出屏幕，断口/线头就落到看不见的地方（2026-11-20 用户裁定改回）。 */
    const cw = crop[2], ch = crop[3];
    const availW = bd.clientWidth || global.innerWidth || 1280;
    const availH = bd.clientHeight || global.innerHeight || 720;
    const viewRatio = availW / Math.max(1, availH);
    const useCover = (cw / ch) >= 1.5 && viewRatio >= 1.25 && viewRatio <= 2.35;
    const sc = useCover ? Math.max(availW / cw, availH / ch) : Math.min(availW / cw, availH / ch);
    wrap.style.width = (cw * sc).toFixed(1) + 'px';
    wrap.style.height = (ch * sc).toFixed(1) + 'px';
    wrap.style.aspectRatio = cw + ' / ' + ch;
    const svg = s('svg', { 'class': 'plate-svg', viewBox: crop.join(' '),
      preserveAspectRatio: 'xMidYMid meet' });
    const defs = s('defs', {});
    const mask = s('mask', { id: 'mgCutMask', maskUnits: 'userSpaceOnUse',
      x: 0, y: 0, width: W, height: H });
    mask.appendChild(s('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }));
    const cuts = s('g', { 'class': 'plate-cuts' });
    mask.appendChild(cuts);
    defs.appendChild(mask);
    const grad = s('radialGradient', { id: 'mgCutGrad' });
    grad.appendChild(s('stop', { offset: '0%', 'stop-color': '#000' }));
    grad.appendChild(s('stop', { offset: '52%', 'stop-color': '#000' }));
    grad.appendChild(s('stop', { offset: '100%', 'stop-color': '#fff' }));
    defs.appendChild(grad);
    /* 图只挂一份，底层虚化副本用 <use> 引用；href 是相对 index.html 的路径 */
    const img = s('image', { id: 'mgPlateSrc', href: plate.image,
      x: 0, y: 0, width: W, height: H });
    defs.appendChild(img);
    svg.appendChild(defs);
    svg.appendChild(s('use', { href: '#mgPlateSrc', 'class': 'plate-under' }));
    const face = s('use', { href: '#mgPlateSrc', 'class': 'plate-face',
      mask: 'url(#mgCutMask)' });
    svg.appendChild(face);
    const embers = s('g', { 'class': 'plate-embers' });
    const pulses = s('g', { 'class': 'plate-pulses' });
    svg.appendChild(embers);
    svg.appendChild(pulses);
    wrap.appendChild(svg);

    const peek = el('button', 'plate-peek', '按住看原图');
    bd.appendChild(wrap);
    bd.appendChild(peek);

    function setCuts() {
      cuts.innerHTML = '';
      wires.forEach(function (w) {
        const r = s('rect', {
          x: w.cut.x - CW / 2, y: w.cut.y - CH / 2,
          width: CW, height: CH, fill: 'url(#mgCutGrad)', 'class': 'cut-rect'
        });
        r.style.transformOrigin = 'center';
        r.style.transformBox = 'fill-box';
        r.style.transform = 'rotate(' + w.cut.angle + 'deg)';
        cuts.appendChild(r);
      });
    }
    function setEmbers() {
      embers.innerHTML = '';
      wires.forEach(function (w, i) {
        if (state[i].done) return;
        endsOf(w).forEach(function (p, k) {
          const x = p[0], y = p[1], held = state[i].held === k;
          embers.appendChild(s('circle', { cx: x, cy: y, r: ER + 2,
            fill: w.color, opacity: .35, 'class': 'plate-halo' }));
          embers.appendChild(s('circle', { cx: x, cy: y, r: ER + 2.4,
            fill: 'rgba(4,7,11,.72)' }));
          embers.appendChild(s('circle', { cx: x, cy: y, r: ER + 1.4,
            fill: 'none', stroke: w.color, 'stroke-width': held ? 2.2 : 1.5 }));
          embers.appendChild(s('circle', { cx: x, cy: y, r: held ? 2.9 : 2.1,
            fill: held ? '#FFF1CE' : '#F0C674' }));
          const hit = s('circle', { cx: x, cy: y, r: HIT, fill: 'transparent',
            'class': 'ember-hit', 'data-i': i, 'data-k': k });
          hit.addEventListener('click', function (e) {
            e.stopPropagation();
            onEnd(i, k);
          });
          embers.appendChild(hit);
        });
      });
    }
    function repair(i) {
      const w = wires[i];
      state[i].done = true; state[i].held = -1; heldWire = -1;
      const rect = cuts.children[i];
      if (rect) rect.style.transform = 'rotate(' + w.cut.angle + 'deg) scaleX(0)';
      /* 电流脉冲只是特效，沿标注路径跑一趟，不是新画的一根线 */
      const pulse = s('path', { d: w.path, fill: 'none', stroke: '#BFF7E6',
        'stroke-width': 2.2, 'stroke-linecap': 'round' });
      pulse.style.strokeDasharray = '26 480';
      pulses.appendChild(pulse);
      if (pulse.animate) {
        pulse.animate(
          [{ strokeDashoffset: 480, opacity: .95 }, { strokeDashoffset: -40, opacity: 0 }],
          { duration: 620, easing: 'cubic-bezier(.2,.7,.2,1)' }
        ).onfinish = function () { if (pulse.parentNode) pulse.parentNode.removeChild(pulse); };
      } else {
        setTimeout(function () { if (pulse.parentNode) pulse.parentNode.removeChild(pulse); }, 620);
      }
      setEmbers();
      const done = state.filter(function (st) { return st.done; }).length;
      if (done === wires.length && round < ROUNDS) {
        /* 这一组接完、还没到总组数：断口复位重接（同一张图、同样的线头位置），
           只重复次数变多。进度条仍按「当前组」的 3 处走（门禁读 0/3），组数靠文案说明。 */
        round++;
        state.forEach(function (st) { st.held = -1; st.done = false; });
        heldWire = -1;
        cuts.innerHTML = ''; pulses.innerHTML = '';
        setCuts(); setEmbers();
        setProg(0, wires.length,
          '第 ' + round + ' / ' + ROUNDS + ' 组：断口已复位，再把这几处接一遍');
        return;
      }
      setProg(done, wires.length,
        done === wires.length ? (ROUNDS > 1 ? '第 ' + round + ' / ' + ROUNDS + ' 组 · 全部接通' : '全部接通')
          : '接上了 · 还有 ' + (wires.length - done) + ' 处断口');
      if (done === wires.length) settle(true, '接线完成 · 任务成功');
    }
    function onEnd(i, k) {
      if (!api || api.done) return;
      const st = state[i];
      if (st.done) return;
      /* 捏住 A 的一头却点了 B 的端头 = 串错线：只松开手、提示，不清已接好的进度
         （2026-11-09 用户裁定取消「接错不重置」惩罚）。 */
      if (heldWire >= 0 && heldWire !== i) {
        state[heldWire].held = -1; heldWire = -1; setEmbers();
        tip('接错线 · 已接的保留，重新捏这头', true); return;
      }
      if (st.held === k) {
        st.held = -1; heldWire = -1;
        setEmbers(); tip('松开线头 · 这头那头都行'); return;
      }
      if (st.held >= 0) { repair(i); return; }
      st.held = k; heldWire = i;
      setEmbers(); tip('已捏住这头 · 点另一头接上（接错线不重置）');
    }
    function setPeek(on) {
      face.setAttribute('mask', on ? 'none' : 'url(#mgCutMask)');
      peek.textContent = on ? '原图（没有断口）' : '按住看原图';
    }
    peek.addEventListener('pointerdown', function (e) { e.preventDefault(); setPeek(true); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) {
      peek.addEventListener(t, function () { setPeek(false); });
    });

    setCuts();
    setEmbers();
    setProg(0, wires.length, ROUNDS > 1
      ? '共 ' + ROUNDS + ' 组、每组 ' + wires.length + ' 处断口：点一头 → 再点另一头，接一组复位再接下一组'
      : '共 ' + wires.length + ' 处断口：点断口这头 → 再点那头，接错线不重置');
  }

  /* ---------- 接线 · 旧版（无板数据时的降级玩法） ---------- */
  function buildWireClassic(bd) {
    /* 条数按档位：普通 4 / 高难 5 / 电路维修 6 —— 电路维修就是"线最多"的那一档 */
    const ALL = ['t', 'a', 'r', 'b', 'g', 'v'];
    const cols = ALL.slice(0, tierN(4, 5, 6));
    const box = el('div', 'wire');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ln');
    const lc = el('div', 'col'), rc = el('div', 'col');
    let sel = null, pairs = [];
    setProg(0, cols.length, '共 ' + cols.length + ' 条线：先点左端，再点右边同色的那一端');
    cols.forEach(function (c) {
      const p = el('div', 'port'); p.dataset.c = c;
      p.onclick = function () {
        if (api.done || p.classList.contains('done')) return;
        if (sel) hintEl(sel, false);
        sel = p; p.classList.add('sel'); hintEl(p, true);
        tip('已选左端（' + (pairs.length + 1) + ' / ' + cols.length + '）：点右边同色的端口');
      };
      lc.appendChild(p);
    });
    shuffled(cols).forEach(function (c) {
      const p = el('div', 'port'); p.dataset.c = c;
      p.onclick = function () {
        if (api.done || !sel || p.classList.contains('done')) return;
        if (p.dataset.c !== sel.dataset.c) {
          sel.classList.remove('sel', 'hint'); sel = null;
          tip('颜色不对 · 已接的保留，另选同色端', true); return;
        }
        const a = sel; a.classList.remove('sel'); a.classList.remove('hint');
        a.classList.add('done'); p.classList.add('done');
        pairs.push([a, p]); sel = null; draw();
        setProg(pairs.length, cols.length,
          pairs.length === cols.length ? '全部接通' : '已接 ' + pairs.length + ' / ' + cols.length + ' 条，继续');
        if (pairs.length === cols.length) settle(true, '接线完成 · 任务成功');
      };
      rc.appendChild(p);
    });
    box.appendChild(lc); box.appendChild(rc); box.appendChild(svg);
    bd.appendChild(box);
    function draw() {
      const bb = box.getBoundingClientRect(); svg.innerHTML = '';
      pairs.forEach(function (pr) {
        const X = pr[0].getBoundingClientRect(), Y = pr[1].getBoundingClientRect();
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M' + (X.right - bb.left) + ' ' + (X.top - bb.top + X.height / 2) +
          ' C' + (X.right - bb.left + 40) + ' ' + (X.top - bb.top + X.height / 2) + ',' +
          (Y.left - bb.left - 40) + ' ' + (Y.top - bb.top + Y.height / 2) + ',' +
          (Y.left - bb.left) + ' ' + (Y.top - bb.top + Y.height / 2));
        p.setAttribute('stroke', '#F0C674');
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke-width', '2');
        svg.appendChild(p);
      });
    }
  }

  /* ---------- 放置 ---------- */
  function buildPlace(bd) {
    /* 零件数按任务配置；槽位永远多一个诱饵 */
    const shapes = cfg('shapes', ['▲', '●', '■', '◆', '✦', '✚']);
    const N = Math.max(2, Math.min(cfg('n', tierN(4, 5, 5)), shapes.length - 1));
    const need = shuffled(shapes.slice(0, N));
    const decoy = shapes.filter(function (s) { return need.indexOf(s) < 0; })[0];
    const slots = shuffled(need.concat([decoy]));
    const wrap = el('div', null);
    const grid = el('div', 'grid'), tray = el('div', 'tray');
    let sel = null, placed = 0;
    /* 槽位水印 + 选中高亮：把"点错反推"变成"看清楚再点"的执行挑战；诱饵仍要辨认。 */
    setProg(0, N, '共 ' + N + ' 个零件：槽位上标着形状，先点下方零件，再点同一个形状的槽（有一个诱饵槽）');
    const clearSlotHints = function () {
      Array.prototype.forEach.call(grid.children, function (d) { d.classList.remove('sel-hint'); });
    };
    slots.forEach(function (s) {
      const d = el('div', 'slot'); d.dataset.s = s;
      if (s === decoy) d.classList.add('decoy');
      d.onclick = function () {
        if (api.done || !sel || d.classList.contains('filled')) return;
        if (d.dataset.s !== sel.dataset.s) {
          sel.classList.remove('sel', 'hint'); sel = null; clearSlotHints();
          tip('形状不符 · 已放的保留，每个零件只认一个槽', true); return;
        }
        d.classList.add('filled'); d.textContent = sel.dataset.s;
        sel.classList.add('used'); sel.classList.remove('sel', 'hint'); sel = null; clearSlotHints();
        placed++;
        setProg(placed, N, placed === N ? '全部归位' : '已放置 ' + placed + ' / ' + N + '，继续');
        if (placed === N) settle(true, '放置完成 · 任务成功');
      };
      grid.appendChild(d);
    });
    shuffled(need).forEach(function (s) {
      const b = el('button', 'blk', s); b.dataset.s = s;
      b.onclick = function () {
        if (api.done || b.classList.contains('used')) return;
        if (sel) hintEl(sel, false);
        sel = b; b.classList.add('sel'); hintEl(b, true);
        clearSlotHints();
        Array.prototype.forEach.call(grid.children, function (d) {
          if (!d.classList.contains('filled') && d.dataset.s === s) d.classList.add('sel-hint');
        });
        tip('已选零件「' + s + '」：点高亮的同形状槽位');
      };
      tray.appendChild(b);
    });
    wrap.appendChild(grid); wrap.appendChild(tray);
    bd.appendChild(wrap);
  }

  /* ---------- 拉闸 / 合闸（专属动态图舞台 + 帧动画 / AI 部件联动） ---------- */
  function buildLever(bd) {
    const row = el('div', 'row lever');
    const rail = el('div', 'rail'), fill = el('i');
    rail.appendChild(fill);
    const stage = el('div', 'lever-stage');
    const bg = el('img', 'lever-bg');
    bg.src = 'assets/minigame/panel-breaker.webp';
    bg.alt = '配电室电闸';
    const armImg = el('img', 'lever-arm-img');
    armImg.src = 'assets/scene/v4/facility/breaker-lever.webp';
    armImg.alt = '电闸拉杆';
    const sheet = el('div', 'lever-sheet');
    const arc = el('div', 'lever-arc');
    stage.appendChild(bg);
    stage.appendChild(armImg);
    stage.appendChild(sheet);
    stage.appendChild(arc);

    /* 使用 Google Flow 生成的 8x4 = 32 帧高帧率序列帧动图（breaker-anim-sheet.webp），拉杆丝滑无突变 */
    const useSheet = true;
    sheet.style.backgroundImage = 'url("assets/minigame/breaker-anim-sheet.webp")';
    sheet.style.display = 'block';
    bg.style.display = 'none';
    armImg.style.display = 'none';

    const hold = el('button', 'mg-hold-btn', '按住不放 · 拉到底');
    row.appendChild(rail); row.appendChild(stage); row.appendChild(hold);
    bd.appendChild(row);
    setProg(0, 1, '按住按钮不放，直到拉杆转到底（约 ' + cfg('hold', 1.2) + ' 秒）');
    let charge = 0, held = false, last = 0, fire = 0;
    hold.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { if (e && e.pointerId != null) hold.setPointerCapture(e.pointerId); } catch (_) {}
      held = true;
    });
    hold.addEventListener('pointerup', function () { held = false; });
    hold.addEventListener('pointercancel', function () { held = false; });
    function loop(ts) {
      if (!api || api.done) return;
      if (!last) last = ts;
      const dt = Math.min(.05, (ts - last) / 1000); last = ts;
      if (held && charge < 1) charge = Math.min(1, charge + dt / cfg('hold', 1.2));
      /* 2026-11-09 取消「松手保持进度」：松手保持已充进度，可分多次按住 */
      fill.style.height = (charge * 100).toFixed(0) + '%';
      if (useSheet) {
        const frame = Math.min(31, Math.floor(charge * 31.99));
        const col = frame % 8, rowIdx = Math.floor(frame / 8);
        sheet.style.backgroundPosition = (col / 7 * 100).toFixed(3) + '% ' + (rowIdx / 3 * 100).toFixed(3) + '%';
      } else {
        armImg.style.transform = 'rotate(' + (-68 * charge).toFixed(1) + 'deg)';
      }
      if (fire > 0) { fire -= dt; if (fire <= 0) stage.classList.remove('fire'); }
      if (charge >= 1) {
        stage.classList.add('fire'); fire = .4;
        setTimeout(function () { settle(true, '电闸已到位'); }, 120);
        return;
      }
      api.anim = requestAnimationFrame(loop);
    }
    api.anim = requestAnimationFrame(loop);
  }

  /* ---------- 高帧率 Google Flow 32 帧连续动图多模态交互（stepLock / dwellBalance / multiStage / beatGate） ---------- */
  function buildAnimHold(bd) {
    const mode = cfg('mode', 'hold');
    const bands = cfg('bands', null);
    const need = Math.max(1, bands ? bands.length : cfg('n', 1));
    const defBand = cfg('band', [60, 82]);
    const dur = cfg('dur', 2.2);
    const dwellNeed = cfg('dwell', 0.8);
    const sheetUrl = cfg('sheet', 'assets/minigame/tank-fill-sheet.webp');
    let done = 0, charge = 0, held = false, last = 0, dwellT = 0, sweepDir = 1, floorCharge = 0;

    function curBand() { return (bands && bands[done]) ? bands[done] : defBand; }

    const row = el('div', 'row lever');
    const rail = el('div', 'rail'), fill = el('i');
    const bandEl = el('div', 'rail-band');
    rail.appendChild(fill);
    rail.appendChild(bandEl);

    function syncBandEl() {
      const b = curBand();
      bandEl.style.display = mode === 'stepLock' ? 'none' : 'block';
      bandEl.style.bottom = b[0] + '%';
      bandEl.style.height = (b[1] - b[0]) + '%';
    }
    syncBandEl();

    const stage = el('div', 'lever-stage');
    stage.style.cursor = 'pointer';
    const sheet = el('div', 'lever-sheet');
    sheet.style.backgroundImage = 'url("' + sheetUrl + '")';
    sheet.style.display = 'block';
    const arc = el('div', 'lever-arc');
    stage.appendChild(sheet);
    stage.appendChild(arc);

    const hold = el('button', 'mg-hold-btn', cfg('btn', '按住推进 · 进绿区松手'));
    row.appendChild(rail); row.appendChild(stage); row.appendChild(hold);
    bd.appendChild(row);
    setProg(done, need, cfg('hint', '按住推进，进入绿色目标区后松手'));

    function flashStage() {
      stage.classList.add('fire');
      setTimeout(function () { stage.classList.remove('fire'); }, 300);
    }

    function advanceDone(msg) {
      done++;
      flashStage();
      setProg(done, need, msg || ('已完成 ' + done + ' / ' + need));
      if (done >= need) {
        setTimeout(function () { settle(true, '校准完成 · 任务成功'); }, 180);
        return true;
      }
      syncBandEl();
      return false;
    }

    function onPress(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (!api || api.done) return;
      if (mode === 'beatGate') {
        const b = curBand(), pct = charge * 100;
        if (pct >= b[0] && pct <= b[1]) {
          advanceDone('节拍锁定 ' + (done + 1) + ' / ' + need);
        } else {
          tip('还没进绿色音准区，等音柱扫进绿带再点', true);
        }
        return;
      }
      try { if (e && e.pointerId != null && e.currentTarget && e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
      held = true;
    }

    function onRelease() {
      if (!held) return;
      held = false;
      if (!api || api.done || mode === 'stepLock' || mode === 'dwellBalance' || mode === 'beatGate') return;
      const b = curBand(), pct = charge * 100;
      if (pct >= b[0] && pct <= b[1]) {
        if (mode === 'multiStage') floorCharge = charge;
        if (advanceDone('档位锁定 ' + (done + 1) + ' / ' + need)) return;
        if (mode !== 'multiStage') charge = 0;
      } else if (pct > floorCharge * 100 + 2) {
        if (mode === 'multiStage') charge = floorCharge;
        tip(pct < b[0] ? '还没到当前绿区，再按住推进' : '过头了，回落到当前档位重调', true);
      }
    }

    [hold, stage].forEach(function (target) {
      target.addEventListener('pointerdown', onPress);
      target.addEventListener('pointerup', onRelease);
      target.addEventListener('pointercancel', onRelease);
    });

    function loop(ts) {
      if (!api || api.done) return;
      if (!last) last = ts;
      const dt = Math.min(.05, (ts - last) / 1000); last = ts;

      if (mode === 'beatGate') {
        charge += sweepDir * dt / dur;
        if (charge >= 1) { charge = 1; sweepDir = -1; }
        else if (charge <= 0) { charge = 0; sweepDir = 1; }
      } else if (mode === 'stepLock') {
        if (held && charge < 1) {
          charge = Math.min(1, charge + dt / dur);
          const segEnd = (done + 1) / need;
          if (charge >= segEnd - 0.005) {
            charge = segEnd;
            if (advanceDone('已锁紧 ' + (done + 1) + ' / ' + need)) return;
          }
        }
      } else {
        const spdMul = mode === 'multiStage' ? (1 + done * 0.22) : 1;
        if (held && charge < 1) charge = Math.min(1, charge + (dt / dur) * spdMul);
        else if (!held && charge > floorCharge) charge = Math.max(floorCharge, charge - dt * 0.36);
      }

      const b = curBand(), pct = charge * 100;
      const inB = mode === 'stepLock' ? (held && pct > (done / need) * 100) : (pct >= b[0] && pct <= b[1]);

      if (mode === 'dwellBalance') {
        if (inB) {
          dwellT += dt;
          if (dwellT >= dwellNeed) {
            dwellT = 0; charge = 0;
            if (advanceDone('稳态锁定 ' + (done + 1) + ' / ' + need)) return;
          }
        } else {
          dwellT = Math.max(0, dwellT - dt * 1.4);
        }
      }

      fill.style.height = pct.toFixed(1) + '%';
      fill.style.background = inB ? '#5ADCA0' : '#F0C674';
      const frame = Math.min(31, Math.floor(charge * 31.99));
      const col = frame % 8, rowIdx = Math.floor(frame / 8);
      sheet.style.backgroundPosition = (col / 7 * 100).toFixed(3) + '% ' + (rowIdx / 3 * 100).toFixed(3) + '%';
      api.anim = requestAnimationFrame(loop);
    }
    api.anim = requestAnimationFrame(loop);
  }

  /* ---------- 多拉杆独立上下推拉（动图舞台联动：氧气循环 / 操作台 / 货箱封条 / 药柜 / 弹药清点） ---------- */
  function buildMultiLever(bd) {
    const n = Math.max(2, cfg('n', 4));
    const dirs = cfg('dirs', []);
    const band = cfg('band', null);
    const dwellNeed = cfg('dwell', 0);
    const sheetUrl = cfg('sheet', 'assets/minigame/cargo-seal-anim-sheet.webp');
    const accent = cfg('color', '#73A7FF');

    const row = el('div', 'row lever');
    const stage = el('div', 'lever-stage');
    stage.style.width = 'min(420px, 78vw)';
    stage.style.height = 'min(360px, 52vh)';
    const sheet = el('div', 'lever-sheet');
    sheet.style.backgroundImage = 'url("' + sheetUrl + '")';
    sheet.style.display = 'block';
    const arc = el('div', 'lever-arc');
    stage.appendChild(sheet);
    stage.appendChild(arc);

    const overlay = el('div', null);
    overlay.style.cssText = 'position:absolute;inset:12px 14px;display:flex;gap:10px;align-items:stretch;justify-content:space-between;z-index:3;';
    stage.appendChild(overlay);
    row.appendChild(stage);
    bd.appendChild(row);

    let done = 0;
    const states = [];
    for (let i = 0; i < n; i++) {
      const dir = dirs[i] || cfg('dir', 'up');
      const st = {
        i: i, dir: dir,
        v: dir === 'down' ? 0.92 : 0.08, // 1=top, 0=bottom
        done: false, dragging: false, dwellT: 0
      };
      const col = el('div', null);
      col.style.cssText = 'flex:1;position:relative;border-radius:10px;background:rgba(10,14,22,0.52);border:1px solid rgba(220,235,250,0.2);touch-action:none;cursor:grab;';
      const lbl = el('div', null, (i + 1) + (dir === 'down' ? ' ▼' : ' ▲'));
      lbl.style.cssText = 'position:absolute;top:6px;left:0;right:0;text-align:center;font-size:12px;font-weight:700;color:' + accent + ';pointer-events:none;text-shadow:0 1px 3px #000;';
      col.appendChild(lbl);

      const rail = el('div', null);
      rail.style.cssText = 'position:absolute;left:50%;top:28px;bottom:14px;width:8px;margin-left:-4px;border-radius:4px;background:rgba(0,0,0,0.65);border:1px solid rgba(255,255,255,0.16);pointer-events:none;';
      col.appendChild(rail);

      if (band) {
        const bEl = el('div', null);
        bEl.style.cssText = 'position:absolute;left:18%;right:18%;bottom:' + band[0] + '%;height:' + (band[1] - band[0]) + '%;border-radius:5px;background:rgba(90,220,160,0.22);border:1.5px dashed #5ADCA0;pointer-events:none;';
        rail.appendChild(bEl);
      }

      const handle = el('div', null);
      handle.style.cssText = 'position:absolute;left:10%;right:10%;height:30px;border-radius:8px;background:#253040;border:2px solid ' + accent + ';box-shadow:0 3px 10px rgba(0,0,0,0.55);pointer-events:none;display:flex;align-items:center;justify-content:center;';
      const bar = el('div', null);
      bar.style.cssText = 'width:58%;height:4px;border-radius:2px;background:' + accent + ';';
      handle.appendChild(bar);
      col.appendChild(handle);
      overlay.appendChild(col);

      st.col = col; st.handle = handle; st.bar = bar; st.lbl = lbl;
      states.push(st);

      function renderSt() {
        const hAvail = Math.max(40, col.clientHeight - 64);
        const topPx = 28 + (1 - st.v) * hAvail;
        handle.style.top = topPx.toFixed(1) + 'px';
        if (st.done) {
          handle.style.borderColor = '#5ADCA0';
          bar.style.background = '#5ADCA0';
          col.style.borderColor = 'rgba(90,220,160,0.65)';
          lbl.textContent = (i + 1) + ' ✓';
          lbl.style.color = '#5ADCA0';
        }
      }
      st.render = renderSt;

      function updateFromPtr(ev) {
        const rect = col.getBoundingClientRect();
        const yMin = rect.top + 28, yMax = rect.bottom - 28;
        const norm = (yMax - ev.clientY) / Math.max(1, yMax - yMin);
        st.v = Math.max(0, Math.min(1, norm));
        if (!band) {
          const hit = (st.dir === 'down') ? (st.v <= 0.12) : (st.v >= 0.88);
          if (hit && !st.done) {
            st.v = st.dir === 'down' ? 0.02 : 0.98;
            st.done = true; st.dragging = false; done++;
            stage.classList.add('fire');
            setTimeout(function () { stage.classList.remove('fire'); }, 220);
            setProg(done, n, '拉杆到位 ' + done + ' / ' + n);
            if (done >= n) setTimeout(function () { settle(true, '全部拉杆到位 · 任务成功'); }, 180);
          }
        }
        renderSt();
      }

      col.addEventListener('pointerdown', function (ev) {
        if (!api || api.done || st.done) return;
        ev.preventDefault();
        try { if (ev.pointerId != null) col.setPointerCapture(ev.pointerId); } catch (_) {}
        st.dragging = true;
        col.style.cursor = 'grabbing';
        updateFromPtr(ev);
      });
      col.addEventListener('pointermove', function (ev) {
        if (!st.dragging || st.done || !api || api.done) return;
        updateFromPtr(ev);
      });
      const stopDrag = function () {
        if (!st.dragging) return;
        st.dragging = false;
        col.style.cursor = st.done ? 'default' : 'grab';
      };
      col.addEventListener('pointerup', stopDrag);
      col.addEventListener('pointercancel', stopDrag);
    }

    setProg(0, n, cfg('hint', '逐一按箭头方向上下拖动所有拉杆'));
    let last = 0;
    function loop(ts) {
      if (!api || api.done) return;
      if (!last) last = ts;
      const dt = Math.min(.05, (ts - last) / 1000); last = ts;
      let sumP = 0;
      states.forEach(function (st) {
        st.render();
        if (band && !st.done) {
          const pct = st.v * 100;
          if (pct >= band[0] && pct <= band[1]) {
            st.dwellT += dt;
            st.handle.style.borderColor = '#5ADCA0';
            if (st.dwellT >= dwellNeed) {
              st.done = true; st.dragging = false; done++;
              stage.classList.add('fire');
              setTimeout(function () { stage.classList.remove('fire'); }, 220);
              setProg(done, n, '拉杆稳态锁定 ' + done + ' / ' + n);
              if (done >= n) setTimeout(function () { settle(true, '全部拉杆到位 · 任务成功'); }, 180);
            }
          } else {
            st.dwellT = Math.max(0, st.dwellT - dt * 1.2);
            st.handle.style.borderColor = accent;
            if (!st.dragging && st.dir === 'up' && st.v > 0.08) st.v = Math.max(0.08, st.v - dt * 0.22);
          }
        }
        const p = st.done ? 1 : (st.dir === 'down' ? (1 - st.v) : st.v);
        sumP += Math.max(0, Math.min(1, p));
      });
      const tot = sumP / n;
      const frame = Math.min(31, Math.floor(tot * 31.99));
      const colIdx = frame % 8, rowIdx = Math.floor(frame / 8);
      sheet.style.backgroundPosition = (colIdx / 7 * 100).toFixed(3) + '% ' + (rowIdx / 3 * 100).toFixed(3) + '%';
      api.anim = requestAnimationFrame(loop);
    }
    api.anim = requestAnimationFrame(loop);
  }

  const BUILD = {
    wire: buildWire, place: buildPlace, lever: buildLever, animHold: buildAnimHold, multiLever: buildMultiLever
  };

  function kindOf(action, label) {
    if (label && BY_LABEL[label]) return BY_LABEL[label];
    return ARCH[action] || 'place';
  }

  /* 保底时长（秒）：到点自动完成，**不是**限时。
     按任务类别给：普通 10、高难 16、电路维修 20。
     目标解谜时间由玩法步数控制（普通 4~6s / 高难 8~10s / 电路 9~12s），
     保底留了约 2 倍的余量，手慢的人也做得完。 */
  const FALLBACK = { normal: 10, hard: 16, circuit: 20 };

  function open(action, opts) {
    ensure();
    close();
    opts = opts || {};
    const kind = kindOf(action, opts.label);
    const tier = opts.tier || 'normal';
    const task = (opts.label && TASKS[opts.label]) || null;
    api = {
      done: false, raf: 0, anim: 0, kind: kind, tier: tier, label: opts.label || null,
      cfg: task || {}, cleanups: [],
      limit: Math.max(3, opts.fallback || (task && task.fallback) ||
        FALLBACK[tier] || FALLBACK.normal),
      t0: performance.now(), onDone: opts.onDone, onCancel: opts.onCancel
    };
    node.style.setProperty('--mg-accent', (task && task.color) || '#F0C674');
    node.querySelector('#mg-t').textContent = opts.title || '任务';
    node.querySelector('#mg-f').textContent = kind === 'plate' ? '直接操作图面部件 · Esc 中断' : 'Esc 或点击右侧按钮可中断';
    node.querySelector('#mg-s').textContent = '—';
    node.querySelector('#mg-tm').textContent = '保底 ' + api.limit + 's';
    node.querySelector('#mg-p').style.width = '0%';
    const bd = node.querySelector('#mg-b');
    bd.innerHTML = '';
    node.classList.add('on');
    bd.appendChild(el('div', 'tip', HINT[kind]));
    /* 图内任务（k:'plate'）：板数据唯一真源在 js/data/plates.js，
       引擎是 js/t2/plate-task.js；引擎接不了（贴图缺失 / 动词未实现）就回退旧玩法。 */
    if (kind === 'plate') {
      const P = global.SKPlateTask;
      const plate = global.SKPlates ? global.SKPlates.forLabel(opts.label) : null;
      if (plate && P && P.build) {
        const host = {
          el: el, cfg: cfg, setProg: setProg, settle: settle, tip: tip, api: api,
          onCleanup: function (fn) { if (api && api.cleanups) api.cleanups.push(fn); },
          fallback: function () {
            if (api && api.done) return;
            bd.innerHTML = '';
            bd.appendChild(el('div', 'tip', HINT.place));
            buildPlace(bd);
          }
        };
        if (P.build(bd, plate, task || {}, host) !== false) {
          api.raf = requestAnimationFrame(tick);
          return kind;
        }
      }
      /* 降级：贴图缺失时仍可玩，只是不在图上作业（file:// 无图也不卡死） */
      bd.innerHTML = '';
      bd.appendChild(el('div', 'tip', HINT.place));
      buildPlace(bd);
      api.raf = requestAnimationFrame(tick);
      return kind;
    }
    (BUILD[kind] || buildPlace)(bd);
    api.raf = requestAnimationFrame(tick);
    return kind;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !api || api.done) return;
    api.done = true;
    if (api.raf) cancelAnimationFrame(api.raf);
    if (api.anim) cancelAnimationFrame(api.anim);
    const cancel = api.onCancel;
    close();
    if (cancel) cancel();
  });

  global.SKMiniGame = Object.freeze({
    open: open,
    close: close,
    kindOf: kindOf,
    isOpen: function () { return !!api && !api.done; },
    /* 只读数据出口：3D 端 / tools 用它导出同一张「任务→玩法」表与保底时长，
       不复制常量。这里只暴露数据，不暴露任何构建函数或对局状态。 */
    data: Object.freeze({
      byLabel: BY_LABEL,
      tasks: TASKS,
      arch: ARCH,
      hint: HINT,
      fallback: FALLBACK,
      /* plate 不进 BUILD（它由 js/t2/plate-task.js 引擎接），但它是合法的
         任务玩法，必须出现在只读数据出口里，否则 3D 导出会判「未知玩法」。 */
      kinds: Object.freeze(Object.keys(BUILD).concat(['plate']))
    })
  });
})(typeof window !== 'undefined' ? window : globalThis);
